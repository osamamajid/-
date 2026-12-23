import { Request } from 'express';
import prisma from '../config/prisma';
import { AuditService } from './audit.service';

export const ATTACHMENT_KINDS = ['IDENTITY', 'SIGNED_COPY', 'OTHER'];
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // حد الطلب على Vercel هو 4.5MB
const MAX_ATTACHMENTS = 20;

const META = { id: true, kind: true, fileName: true, mimeType: true, size: true, createdAt: true } as const;

// النوع يُعرف من محتوى الملف لا من اسمه
const detectMimeType = (data: Buffer): string | null => {
  if (data.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') {
    return 'image/webp';
  }
  return null;
};

export class AttachmentService {
  static async list(contractId: string) {
    return prisma.contractAttachment.findMany({
      where: { contractId },
      orderBy: { createdAt: 'asc' },
      select: META,
    });
  }

  static async add(contractId: string, file: { kind: string; fileName: string; data: unknown }, req?: Request) {
    const { kind, data } = file;
    const fileName = file.fileName.replace(/[\u0000-\u001f<>/\\"]/g, '').trim().slice(0, 150) || 'مرفق';
    if (!Buffer.isBuffer(data) || data.length === 0) throw new Error('الملف فارغ أو نوعه غير مدعوم');
    if (!ATTACHMENT_KINDS.includes(kind)) throw new Error('نوع المرفق غير صحيح');
    const mimeType = detectMimeType(data);
    if (!mimeType) throw new Error('المسموح به صور JPG وPNG وWEBP وملفات PDF فقط');

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
      select: { deletedAt: true, _count: { select: { attachments: true } } },
    });
    if (!contract || contract.deletedAt) throw new Error('العقد غير موجود');
    if (contract._count.attachments >= MAX_ATTACHMENTS) {
      throw new Error(`الحد الأقصى ${MAX_ATTACHMENTS} مرفقاً لكل عقد`);
    }

    const attachment = await prisma.contractAttachment.create({
      data: { contractId, kind, fileName, mimeType, size: data.length, data },
      select: META,
    });
    await AuditService.log({
      userId: req?.user?.userId,
      action: 'ATTACHMENT_ADD',
      entity: 'Contract',
      entityId: contractId,
      details: { attachmentId: attachment.id, kind, fileName },
      req,
    });
    return attachment;
  }

  static async get(contractId: string, id: string, req?: Request) {
    const attachment = await prisma.contractAttachment.findFirst({
      where: { id, contractId, contract: { deletedAt: null } },
    });
    if (!attachment) throw new Error('المرفق غير موجود');
    // المرفقات قد تكون صور هويات، لذلك يُسجَّل من فتحها
    await AuditService.log({
      userId: req?.user?.userId,
      action: 'ATTACHMENT_VIEW',
      entity: 'Contract',
      entityId: contractId,
      details: { attachmentId: id, fileName: attachment.fileName },
      req,
    });
    return attachment;
  }

  static async remove(contractId: string, id: string, req?: Request) {
    const attachment = await prisma.contractAttachment.findFirst({ where: { id, contractId }, select: META });
    if (!attachment) throw new Error('المرفق غير موجود');
    await prisma.contractAttachment.delete({ where: { id } });
    await AuditService.log({
      userId: req?.user?.userId,
      action: 'ATTACHMENT_DELETE',
      entity: 'Contract',
      entityId: contractId,
      details: { attachmentId: id, kind: attachment.kind, fileName: attachment.fileName },
      req,
    });
    return { deleted: true };
  }
}
