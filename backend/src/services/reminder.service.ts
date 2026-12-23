import { Request } from 'express';
import prisma from '../config/prisma';
import { ENV } from '../config/env';
import { PaymentService } from './payment.service';
import { AuditService } from './audit.service';
import { officeDay } from '../utils/date.utils';

const DIGEST_DUE_DAYS = 3;
const DIGEST_EXPIRY_DAYS = 30;

// يحوّل الرقم العراقي المحلي (07...) إلى الصيغة الدولية التي يقبلها واتساب
export const toWhatsAppNumber = (phone: string): string | null => {
  const latin = phone.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  let digits = latin.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^07\d{9}$/.test(digits)) digits = `964${digits.slice(1)}`;
  else if (/^7\d{9}$/.test(digits)) digits = `964${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
};

export class ReminderService {
  static isConfigured() {
    return !!(ENV.WHATSAPP_ACCESS_TOKEN && ENV.WHATSAPP_PHONE_NUMBER_ID && ENV.WHATSAPP_TEMPLATE);
  }

  private static async sendTemplate(to: string, parameters: string[]) {
    const response = await fetch(`${ENV.WHATSAPP_API_URL}/${ENV.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ENV.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: ENV.WHATSAPP_TEMPLATE,
          language: { code: 'ar' },
          components: [{ type: 'body', parameters: parameters.map((text) => ({ type: 'text', text })) }],
        },
      }),
    });
    if (!response.ok) {
      const body: any = await response.json().catch(() => null);
      throw new Error(`رفض واتساب الرسالة: ${body?.error?.message || response.status}`);
    }
  }

  // ملخص يومي لرقم المكتب، مرة واحدة في اليوم مهما تكرر الاستدعاء
  static async sendDailyDigest({ force = false } = {}) {
    if (!this.isConfigured()) return { sent: false, reason: 'لم يُربط حساب واتساب بعد' };

    const setting = await prisma.setting.findUnique({ where: { key: 'office_whatsapp' } });
    const to = toWhatsAppNumber(setting?.value || '');
    if (!to) return { sent: false, reason: 'رقم واتساب المكتب غير مسجل أو غير صحيح في الإعدادات' };

    const { overdue, upcoming, expiring } = await PaymentService.getFollowUp(DIGEST_DUE_DAYS, DIGEST_EXPIRY_DAYS);
    if (!force && overdue.length + upcoming.length + expiring.length === 0) {
      return { sent: false, reason: 'لا يوجد ما يحتاج متابعة اليوم' };
    }

    const day = officeDay();
    const parameters = [day, overdue.length, upcoming.length, expiring.length].map(String);
    if (force) {
      await this.sendTemplate(to, parameters);
      return { sent: true };
    }

    // الحجز قبل الإرسال يمنع التكرار، ويُلغى عند الفشل ليُعاد في المحاولة التالية
    const { count } = await prisma.reminderLog.createMany({
      data: { kind: 'DIGEST', targetId: 'office', day },
      skipDuplicates: true,
    });
    if (count === 0) return { sent: false, reason: 'أُرسل ملخص اليوم من قبل' };
    try {
      await this.sendTemplate(to, parameters);
    } catch (error) {
      await prisma.reminderLog.deleteMany({ where: { kind: 'DIGEST', targetId: 'office', day } });
      throw error;
    }
    return { sent: true };
  }

  // يُسجَّل عند فتح واتساب برسالة جاهزة لعميل
  static async logManual(kind: string, targetId: string, req?: Request) {
    const exists =
      kind === 'INSTALLMENT'
        ? await prisma.installment.count({ where: { id: targetId } })
        : await prisma.contract.count({ where: { id: targetId, deletedAt: null } });
    if (!exists) throw new Error('العنصر المطلوب التذكير به غير موجود');

    await prisma.reminderLog.createMany({ data: { kind, targetId, day: officeDay() }, skipDuplicates: true });
    await AuditService.log({
      userId: req?.user?.userId,
      action: 'WHATSAPP_REMINDER',
      entity: kind === 'INSTALLMENT' ? 'Installment' : 'Contract',
      entityId: targetId,
      req,
    });
    return { logged: true };
  }
}
