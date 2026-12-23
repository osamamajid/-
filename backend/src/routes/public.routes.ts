import { Router } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import prisma from '../config/prisma';
import { ENV } from '../config/env';
import { ContractService } from '../services/contract.service';
import { ReminderService } from '../services/reminder.service';
import { respond } from '../utils/handler.utils';
import { sendError, sendSuccess } from '../utils/response.utils';
import { isApprovedStatus } from '../utils/contractStatus.utils';

const router = Router();

// صفحة التحقق مفتوحة لمن يحمل الرمز المطبوع: تكفي للمقارنة ولا تكشف الهاتف ولا رقم الهوية كاملاً
router.get('/verify/:token', async (req, res) => {
  const found = await prisma.contract.findUnique({
    where: { verifyToken: req.params.token },
    select: { id: true, deletedAt: true },
  });
  if (!found || found.deletedAt) return sendError(res, 'لا يوجد عقد محفوظ بهذا الرمز', 404);

  const [contract, company, currency] = await Promise.all([
    ContractService.getContractById(found.id),
    prisma.setting.findUnique({ where: { key: 'company_name' } }),
    prisma.setting.findUnique({ where: { key: 'default_currency' } }),
  ]);
  const printed = typeof req.query.h === 'string' ? req.query.h.toUpperCase() : null;

  return sendSuccess(res, {
    contractNumber: contract.contractNumber,
    typeName: contract.contractType.name,
    companyName: company?.value || null,
    customerName: contract.customer.fullName,
    customerIdEnding: contract.customer.nationalId?.slice(-3) || null,
    issueDate: contract.issueDate,
    startDate: contract.startDate,
    endDate: contract.endDate,
    totalAmount: contract.totalAmount,
    currency: currency?.value || 'IQD',
    status: contract.status,
    isApproved: isApprovedStatus(contract.status),
    matches: printed ? printed === contract.fingerprint : null,
    installments: contract.installments.map((i) => ({ sequence: i.sequence, dueDate: i.dueDate, amount: i.amount })),
  }, 'تم العثور على العقد');
});

const digest = (value: string) => createHash('sha256').update(value).digest();

// يستدعيه المجدول مرة يومياً
router.get('/cron/daily', (req, res, next) => {
  const expected = ENV.CRON_SECRET;
  if (!expected || !timingSafeEqual(digest(req.headers.authorization || ''), digest(`Bearer ${expected}`))) {
    return sendError(res, 'غير مصرح', 401);
  }
  next();
}, respond(() => ReminderService.sendDailyDigest(), 'اكتملت المهمة اليومية'));

export default router;
