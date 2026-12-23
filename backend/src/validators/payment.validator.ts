import { z } from 'zod';

const isoDate = (message: string) =>
  z.string({ required_error: message, invalid_type_error: message })
    .regex(/^\d{4}-\d{2}-\d{2}$/, message)
    .refine((value) => !Number.isNaN(Date.parse(value)), message);

const money = z
  .number({ required_error: 'المبلغ مطلوب', invalid_type_error: 'المبلغ يجب أن يكون رقماً' })
  .finite('المبلغ غير صحيح')
  .min(0.01, 'المبلغ يجب أن يكون أكبر من صفر')
  .max(1000000000000, 'المبلغ يتجاوز الحد المسموح');

const plainText = (max: number) =>
  z.string().trim().max(max, 'النص طويل جداً').refine((v) => !/[<>]/.test(v), 'يحتوي الحقل على رموز غير مسموحة');

export const scheduleSchema = z.object({
  body: z.object({
    installments: z.array(z.object({ dueDate: isoDate('تاريخ الاستحقاق غير صحيح'), amount: money })).max(120, 'الحد الأقصى 120 قسطاً'),
  }),
});

export const paymentSchema = z.object({
  body: z.object({
    amount: money,
    paidAt: isoDate('تاريخ الدفع غير صحيح'),
    method: z.enum(['CASH', 'BANK_TRANSFER', 'CHEQUE']),
    note: plainText(500).optional().nullable(),
  }),
});

export const voidPaymentSchema = z.object({
  body: z.object({ reason: plainText(500).refine((v) => v.length >= 3, 'سبب الإلغاء مطلوب') }),
});

export const reminderSchema = z.object({
  body: z.object({ kind: z.enum(['INSTALLMENT', 'EXPIRY']), targetId: z.string().uuid('العنصر غير صحيح') }),
});

export const renewSchema = z.object({
  body: z.object({
    startDate: isoDate('تاريخ البداية غير صحيح'),
    endDate: isoDate('تاريخ الانتهاء غير صحيح').optional().nullable(),
    totalAmount: z.number().finite().nonnegative('قيمة العقد يجب أن تكون رقماً موجباً').max(1000000000000),
  }).refine((b) => !b.endDate || b.endDate >= b.startDate, {
    message: 'تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية',
    path: ['endDate'],
  }),
});

export const statusSchema = z.object({
  body: z.object({
    status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'EXPIRED', 'CANCELLED']),
    reason: plainText(1000).optional().nullable(),
  }),
});
