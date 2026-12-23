import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { demoProtection } from '../middleware/demo.middleware';
import { requirePermission, requireRoles } from '../middleware/rbac.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { PaymentService } from '../services/payment.service';
import { ReminderService } from '../services/reminder.service';
import { respond } from '../utils/handler.utils';
import { paymentSchema, reminderSchema, voidPaymentSchema } from '../validators/payment.validator';

const router = Router();

router.use(authenticate);
router.use(demoProtection);

router.get('/follow-up', requirePermission('contracts:view'), respond(() => PaymentService.getFollowUp(), 'تم استرجاع قائمة المتابعة'));

router.post(
  '/installments/:id/payments',
  requirePermission('contracts:edit'),
  validateRequest(paymentSchema),
  respond((req) => PaymentService.recordPayment(req.params.id, req.body, req), 'تم تسجيل الدفعة بنجاح', 201)
);

// إلغاء دفعة مسجلة قرار للمدير
router.post(
  '/:id/void',
  requirePermission('contracts:approve'),
  validateRequest(voidPaymentSchema),
  respond((req) => PaymentService.voidPayment(req.params.id, req.body.reason, req), 'تم إلغاء الدفعة')
);

router.post(
  '/reminders',
  requirePermission('contracts:edit'),
  validateRequest(reminderSchema),
  respond((req) => ReminderService.logManual(req.body.kind, req.body.targetId, req), 'تم تسجيل التذكير')
);

router.post(
  '/reminders/test',
  requireRoles('ADMIN'),
  respond(() => ReminderService.sendDailyDigest({ force: true }), 'تمت محاولة الإرسال')
);

export default router;
