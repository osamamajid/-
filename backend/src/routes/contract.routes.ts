import express, { Router } from 'express';
import { ContractController } from '../controllers/contract.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requirePermission, requireRoles } from '../middleware/rbac.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { createContractSchema, updateContractSchema } from '../validators/contract.validator';
import { demoProtection, isDemoUser } from '../middleware/demo.middleware';
import { renewSchema, scheduleSchema, statusSchema } from '../validators/payment.validator';
import { AttachmentService, MAX_ATTACHMENT_BYTES } from '../services/attachment.service';
import { ContractService } from '../services/contract.service';
import { PaymentService } from '../services/payment.service';
import { respond } from '../utils/handler.utils';
import { sendError } from '../utils/response.utils';

const router = Router();

router.use(authenticate);
router.use(demoProtection);

// تنبيهات انتهاء العقود
router.get('/expiring-alerts', requirePermission('contracts:view'), ContractController.getExpiringAlerts);

// تسجيل طباعة أو تصدير PDF
router.post('/log-export', requirePermission('contracts:print'), ContractController.logPdfExport);

// استعراض وتفاصيل
router.get('/', requirePermission('contracts:view'), ContractController.getContracts);
router.get('/:id', requirePermission('contracts:view'), ContractController.getContractById);

// إنشاء وتعديل
router.post('/', requirePermission('contracts:create'), validateRequest(createContractSchema), ContractController.createContract);
router.put('/:id', requirePermission('contracts:edit'), validateRequest(updateContractSchema), ContractController.updateContract);
router.patch('/:id/status', requirePermission('contracts:edit'), validateRequest(statusSchema), ContractController.updateStatus);

// تجديد: عقد جديد من القديم مع بقاء الأصل
router.post(
  '/:id/renew',
  requirePermission('contracts:create'),
  validateRequest(renewSchema),
  respond((req) => ContractService.renewContract(req.params.id, req.body, req), 'تم إنشاء العقد المجدد كمسودة', 201)
);

// جدول الدفعات
router.put(
  '/:id/installments',
  requirePermission('contracts:edit'),
  validateRequest(scheduleSchema),
  respond((req) => PaymentService.replaceSchedule(req.params.id, req.body.installments, req), 'تم حفظ جدول الدفعات')
);

// المرفقات: الملف يُرسل خاماً، واسمه ونوعه في الترويسة
router.post(
  '/:id/attachments',
  requirePermission('contracts:edit'),
  (req, res, next) =>
    isDemoUser(req) ? sendError(res, 'رفع الملفات غير متاح في الحساب التجريبي', 403) : next(),
  express.raw({ type: ['image/*', 'application/pdf'], limit: MAX_ATTACHMENT_BYTES }),
  respond((req) => {
    const header = (name: string) => decodeURIComponent(String(req.headers[name] || ''));
    return AttachmentService.add(
      req.params.id,
      { kind: header('x-file-kind'), fileName: header('x-file-name'), data: req.body },
      req
    );
  }, 'تم رفع المرفق', 201)
);
router.get('/:id/attachments/:attachmentId', requirePermission('contracts:view'), async (req, res) => {
  try {
    const file = await AttachmentService.get(req.params.id, req.params.attachmentId, req);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.end(file.data);
  } catch (error: any) {
    return sendError(res, error.message || 'المرفق غير موجود', 404);
  }
});
router.delete(
  '/:id/attachments/:attachmentId',
  requirePermission('contracts:edit'),
  respond((req) => AttachmentService.remove(req.params.id, req.params.attachmentId, req), 'تم حذف المرفق')
);

// أرشفة واستعادة وحذف
router.patch('/:id/archive', requirePermission('contracts:archive'), ContractController.archiveContract);
router.patch('/:id/restore', requirePermission('contracts:archive'), ContractController.restoreContract);
router.delete('/:id', requirePermission('contracts:delete'), ContractController.deleteContract);

export default router;
