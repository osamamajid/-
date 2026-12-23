// يحتاج قاعدة بيانات محلية مؤقتة اسمها يحتوي test، بعد migrate deploy ثم db:seed
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';

const url = new URL(process.env.DATABASE_URL || 'postgresql://missing');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('test')) {
  throw new Error('DATABASE_URL must point to a local database whose name contains "test"');
}
Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'integration-test-secret-integration-test',
  LOAD_TEST: 'true',
  CRON_SECRET: 'cron-test-secret',
  WHATSAPP_ACCESS_TOKEN: 'test-token',
  WHATSAPP_PHONE_NUMBER_ID: '111',
  WHATSAPP_TEMPLATE: 'mithaq_daily_digest',
});

let prisma: any;
let signToken: any;
let api: Server;
let whatsapp: Server;
let base = '';
let whatsappFails = false;
const sentMessages: any[] = [];
const tokens: Record<string, string> = {};
let typeId = '';
let customerId = '';
let values: Record<string, unknown> = {};

const listen = (server: Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`))
  );

const call = async (user: string | null, method: string, path: string, body?: any, headers: Record<string, string> = {}) => {
  const raw = Buffer.isBuffer(body);
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}),
      ...(raw ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const isJson = res.headers.get('content-type')?.includes('json');
  return { status: res.status, headers: res.headers, body: isJson ? await res.json() : Buffer.from(await res.arrayBuffer()) } as any;
};

const day = (offset: number) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());
  return new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
};

const newContract = async (user: string, extra: object = {}) => {
  const res = await call(user, 'POST', '/contracts', {
    contractTypeId: typeId, customerId, startDate: day(-300), endDate: day(200), totalAmount: 1000, status: 'ACTIVE', values, ...extra,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
};

before(async () => {
  whatsapp = createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c)).on('end', () => {
      res.statusCode = whatsappFails ? 400 : 200;
      if (!whatsappFails) sentMessages.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(data) });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(whatsappFails ? { error: { message: 'bad template' } } : { messages: [{ id: 'x' }] }));
    });
  });
  process.env.WHATSAPP_API_URL = await listen(whatsapp);
  prisma = (await import('../src/config/prisma')).default;
  signToken = (await import('../src/utils/jwt.utils')).signToken;
  api = createServer((await import('../src/app')).default);
  base = await listen(api);

  for (const username of ['admin', 'employee', 'viewer', 'demo']) {
    const u = await prisma.user.update({ where: { username }, data: { mustChangePassword: false }, include: { role: true } });
    tokens[username] = signToken({ userId: u.id, username, role: u.role.name, roleName: '', tokenVersion: u.tokenVersion });
  }
  await prisma.reminderLog.deleteMany();
  typeId = (await prisma.contractType.findUnique({ where: { code: 'GENERAL' } })).id;
  customerId = (await prisma.customer.findUnique({ where: { customerNumber: 'CUST-0001' } })).id;
  values = { first_party: 'شركة الاختبار', second_party: 'أحمد علي', agreement_subject: 'موضوع', mutual_obligations: 'التزامات' };
});

after(async () => {
  api?.close();
  whatsapp?.close();
  await prisma?.$disconnect();
});

test('seed: one default template per type, each with fields', async () => {
  const types = await prisma.contractType.findMany({ include: { templates: { include: { fields: true } } } });
  for (const t of types.filter((x: any) => ['TRAFFIC', 'RENTAL', 'SALE', 'SERVICE', 'EMPLOYMENT', 'GENERAL'].includes(x.code))) {
    assert.equal(t.templates.length, 1, t.code);
    assert.ok(t.templates[0].fields.length > 0, t.code);
  }
});

test('expiring count: includes today, excludes yesterday and day 31, same in every place', async () => {
  const count = async () => (await call('admin', 'GET', '/dashboard/stats')).body.data.kpis.expiringSoon;
  const start = await count();
  for (const offset of [-1, 0, 7, 8, 30, 31]) await newContract('admin', { endDate: day(offset) });
  const now = await count();
  assert.equal(now.within7Days - start.within7Days, 2);
  assert.equal(now.within15Days - start.within15Days, 3);
  assert.equal(now.within30Days - start.within30Days, 4);
  const alerts = (await call('admin', 'GET', '/contracts/expiring-alerts')).body.data;
  const list = (await call('admin', 'GET', '/contracts?expiringWithinDays=30&limit=100')).body.meta.total;
  assert.deepEqual([alerts.count7, alerts.count30, list], [now.within7Days, now.within30Days, now.within30Days]);
});

test('approval: employee submits, cannot approve or edit; manager returns with reason then approves', async () => {
  const c = await newContract('employee');
  assert.equal(c.status, 'PENDING_APPROVAL');
  const status = (user: string, s: string, reason?: string) => call(user, 'PATCH', `/contracts/${c.id}/status`, { status: s, reason });
  assert.equal((await status('employee', 'ACTIVE')).status, 400);
  assert.equal((await status('viewer', 'ACTIVE')).status, 403);
  assert.equal((await call('employee', 'PUT', `/contracts/${c.id}`, { totalAmount: 5 })).status, 400);
  assert.equal((await call('employee', 'POST', '/contracts/log-export', { contractId: c.id })).status, 403);

  const returned = (await status('admin', 'DRAFT', 'المبلغ ناقص')).body.data;
  assert.equal(returned.rejectionReason, 'المبلغ ناقص');
  const edited = (await call('employee', 'PUT', `/contracts/${c.id}`, { totalAmount: 2000, status: 'ACTIVE' })).body.data;
  assert.deepEqual([edited.status, edited.totalAmount, edited.rejectionReason], ['PENDING_APPROVAL', 2000, null]);

  const approved = (await status('admin', 'ACTIVE')).body.data;
  assert.equal(approved.status, 'ACTIVE');
  assert.ok(approved.approvedAt && approved.approvedBy.fullName);
  assert.equal((await call('admin', 'PUT', `/contracts/${c.id}`, { totalAmount: 5 })).status, 400);
  assert.equal((await status('employee', 'DRAFT')).status, 400);
  assert.equal((await call('employee', 'POST', '/contracts/log-export', { contractId: c.id })).status, 200);
  assert.equal((await status('admin', 'NOPE')).status, 422);
});

test('payments: schedule must match the total; partial, overpay, concurrent and voided payments', async () => {
  const c = await newContract('admin');
  const schedule = (installments: any[]) => call('employee', 'PUT', `/contracts/${c.id}/installments`, { installments });
  assert.equal((await schedule([{ dueDate: day(0), amount: 999 }])).status, 400);
  const saved = await schedule([{ dueDate: day(5), amount: 600.5 }, { dueDate: day(-1), amount: 399.5 }]);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const [first, second] = saved.body.data;
  assert.deepEqual([first.state, first.amount, second.state], ['OVERDUE', 399.5, 'PENDING']);

  const pay = (id: string, amount: number, paidAt = day(0), user = 'employee') =>
    call(user, 'POST', `/payments/installments/${id}/payments`, { amount, paidAt, method: 'CASH' });
  assert.equal((await pay(first.id, 10, day(0), 'viewer')).status, 403);
  assert.equal((await pay(first.id, 10, day(1))).status, 400);
  assert.equal((await pay(second.id, 100)).body.data[1].state, 'PARTIAL');
  assert.equal((await pay(second.id, 500.51)).status, 400);
  const race = await Promise.all([pay(first.id, 399.5), pay(first.id, 399.5), pay(first.id, 399.5)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 400, 400]);
  assert.equal((await schedule([{ dueDate: day(5), amount: 1000 }])).status, 400);

  const current = (await call('viewer', 'GET', `/contracts/${c.id}`)).body.data.installments;
  assert.equal(current[0].state, 'PAID');
  const paymentId = current[0].payments[0].id;
  assert.equal((await call('employee', 'POST', `/payments/${paymentId}/void`, { reason: 'خطأ' })).status, 403);
  const voided = (await call('admin', 'POST', `/payments/${paymentId}/void`, { reason: 'خطأ في المبلغ' })).body.data;
  assert.deepEqual([voided[0].state, voided[0].remaining, voided[0].payments.length], ['OVERDUE', 399.5, 1]);
  assert.equal((await call('admin', 'POST', `/payments/${paymentId}/void`, { reason: 'مرة ثانية' })).status, 400);

  const follow = (await call('viewer', 'GET', '/payments/follow-up')).body.data;
  assert.ok(follow.overdue.some((i: any) => i.id === first.id && i.contract.customer.phone));
  assert.ok(follow.upcoming.some((i: any) => i.id === second.id && i.remaining === 500.5));

  await call('employee', 'POST', '/payments/reminders', { kind: 'INSTALLMENT', targetId: first.id });
  const reminded = (await call('viewer', 'GET', '/payments/follow-up')).body.data.overdue.find((i: any) => i.id === first.id);
  assert.ok(reminded.lastReminderAt);

  await call('admin', 'PATCH', `/contracts/${c.id}/status`, { status: 'CANCELLED' });
  const after = (await call('viewer', 'GET', '/payments/follow-up')).body.data;
  assert.ok(!after.overdue.some((i: any) => i.id === first.id));
});

test('renewal: copies the original terms, keeps the original, only once', async () => {
  const c = await newContract('admin', { endDate: day(3) });
  const before = (await call('admin', 'GET', '/dashboard/stats')).body.data.kpis.expiringSoon.within7Days;
  const renew = () => call('employee', 'POST', `/contracts/${c.id}/renew`, { startDate: day(4), endDate: day(369), totalAmount: 1200 });
  await prisma.contractTemplate.updateMany({ where: { contractTypeId: typeId }, data: { termsAndConditions: 'بنود جديدة' } });
  const res = await renew();
  await prisma.contractTemplate.updateMany({ where: { contractTypeId: typeId }, data: { termsAndConditions: c.termsAndConditions } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const n = res.body.data;
  assert.deepEqual(
    [n.status, n.totalAmount, n.termsAndConditions, n.renewedFrom.id, n.valuesMap.first_party],
    ['DRAFT', 1200, c.termsAndConditions, c.id, 'شركة الاختبار']
  );
  assert.equal((await renew()).status, 400);
  const original = (await call('admin', 'GET', `/contracts/${c.id}`)).body.data;
  assert.deepEqual([original.status, original.totalAmount, original.renewals.length], ['ACTIVE', 1000, 1]);
  const expiring = (await call('admin', 'GET', '/dashboard/stats')).body.data.kpis.expiringSoon.within7Days;
  assert.equal(expiring, before - 1);
  assert.equal((await call('admin', 'POST', `/contracts/${n.id}/renew`, { startDate: day(4), totalAmount: 1 })).status, 400);
});

test('verification: public, matches the printed fingerprint, detects changes, hides private data', async () => {
  const c = await newContract('admin', { status: 'DRAFT' });
  const check = async (h: string) => (await call(null, 'GET', `/verify/${c.verifyToken}?h=${h}`)).body.data;
  assert.equal((await check(c.fingerprint)).isApproved, false);
  await call('admin', 'PATCH', `/contracts/${c.id}/status`, { status: 'ACTIVE' });
  const ok = await check(c.fingerprint);
  assert.deepEqual([ok.isApproved, ok.matches], [true, true]);
  const text = JSON.stringify(ok);
  const customer = await prisma.customer.findUnique({ where: { id: customerId } });
  assert.ok(!text.includes(customer.phone) && !text.includes(customer.nationalId) && !text.includes(c.id));
  await prisma.contract.update({ where: { id: c.id }, data: { totalAmount: 9 } });
  assert.equal((await check(c.fingerprint)).matches, false);
  await call('admin', 'DELETE', `/contracts/${c.id}`);
  assert.equal((await call(null, 'GET', `/verify/${c.verifyToken}`)).status, 404);
  assert.equal((await call(null, 'GET', '/verify/not-a-token')).status, 404);
});

test('attachments: content decides the type, size limit, access and removal', async () => {
  const c = await newContract('admin');
  const pdf = Buffer.from('%PDF-1.4 test');
  const up = (user: string, body: Buffer, type = 'application/pdf') =>
    call(user, 'POST', `/contracts/${c.id}/attachments`, body, {
      'Content-Type': type, 'X-File-Name': encodeURIComponent('هوية.pdf'), 'X-File-Kind': 'IDENTITY',
    });
  assert.equal((await up('viewer', pdf)).status, 403);
  assert.equal((await up('demo', pdf)).status, 403);
  assert.equal((await up('employee', Buffer.from('<html>'), 'image/png')).status, 400);
  assert.equal((await up('employee', Buffer.alloc(4 * 1024 * 1024 + 1))).status, 413);
  const added = await up('employee', pdf);
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.deepEqual([added.body.data.fileName, added.body.data.data], ['هوية.pdf', undefined]);
  const path = `/contracts/${c.id}/attachments/${added.body.data.id}`;
  assert.equal((await call(null, 'GET', path)).status, 401);
  const got = await call('viewer', 'GET', path);
  assert.ok(got.body.equals(pdf));
  const other = await newContract('admin');
  assert.equal((await call('viewer', 'GET', `/contracts/${other.id}/attachments/${added.body.data.id}`)).status, 404);
  assert.equal((await call('viewer', 'DELETE', path)).status, 403);
  assert.equal((await call('employee', 'DELETE', path)).status, 200);
  assert.equal((await call('employee', 'GET', path)).status, 404);
});

test('daily digest: needs the secret and an office number, sends once, retries after failure', async () => {
  const run = (secret = 'cron-test-secret') => call(null, 'GET', '/cron/daily', undefined, { Authorization: `Bearer ${secret}` });
  assert.equal((await run('wrong')).status, 401);
  await prisma.setting.deleteMany({ where: { key: 'office_whatsapp' } });
  assert.equal((await run()).body.data.sent, false);
  await call('admin', 'PUT', '/settings', { office_whatsapp: '0770 123 4567' });
  whatsappFails = true;
  assert.equal((await run()).status, 400);
  whatsappFails = false;
  assert.equal((await run()).body.data.sent, true);
  assert.equal((await run()).body.data.sent, false);
  assert.equal(sentMessages.length, 1);
  const [m] = sentMessages;
  assert.deepEqual([m.url, m.auth, m.body.to, m.body.template.name], ['/111/messages', 'Bearer test-token', '9647701234567', 'mithaq_daily_digest']);
  assert.equal(m.body.template.components[0].parameters.length, 4);
  assert.equal((await call('employee', 'POST', '/payments/reminders/test')).status, 403);
});
