import prisma from '../config/prisma';
import { generateNextContractNumber } from '../utils/contractNumber.utils';
import { AuditService } from './audit.service';
import { Request } from 'express';
import { validateAndNormalizeContractValues } from '../utils/contractValue.utils';
import { buildContractSnapshot, getDefaultTemplate, parseFieldsSnapshot } from '../utils/contractSnapshot.utils';
import { expiringContractsWhere } from '../utils/contractQueries.utils';
import { contractFingerprint } from '../utils/contractFingerprint.utils';
import { canChangeStatus, isApprovedStatus, statusOnSave } from '../utils/contractStatus.utils';
import { userHasPermission } from '../utils/permission.utils';
import { PaymentService } from './payment.service';
import { AttachmentService } from './attachment.service';

const isApprover = (req?: Request) => userHasPermission(req?.user, 'contracts:approve');
const approvalStamp = (status: string, req?: Request) =>
  isApprovedStatus(status) ? { approvedById: req?.user?.userId, approvedAt: new Date(), rejectionReason: null } : {};

export class ContractService {
  static async getContracts(query: {
    search?: string;
    typeId?: string;
    status?: string;
    customerId?: string;
    isArchived?: string;
    startDateFrom?: string;
    startDateTo?: string;
    endDateFrom?: string;
    endDateTo?: string;
    expiringWithinDays?: string;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const sortField = query.sortBy || 'createdAt';
    const sortDirection = query.sortOrder || 'desc';

    const where: any = {
      deletedAt: null, // استبعاد المحذوف ناعماً
    };

    // أرشيف أو نشط
    if (query.isArchived === 'true') {
      where.isArchived = true;
    } else if (query.isArchived === 'false' || query.isArchived === undefined) {
      where.isArchived = false;
    }

    if (query.typeId) {
      where.contractTypeId = query.typeId;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.customerId) {
      where.customerId = query.customerId;
    }

    // البحث متعدد المعايير
    if (query.search) {
      const s = query.search.trim();
      where.OR = [
        { contractNumber: { contains: s } },
        { customer: { fullName: { contains: s } } },
        { customer: { phone: { contains: s } } },
        { customer: { nationalId: { contains: s } } },
        { notes: { contains: s } },
      ];
    }

    // فلترة التواريخ
    if (query.startDateFrom || query.startDateTo) {
      where.startDate = {};
      if (query.startDateFrom) where.startDate.gte = new Date(query.startDateFrom);
      if (query.startDateTo) where.startDate.lte = new Date(query.startDateTo);
    }

    if (query.endDateFrom || query.endDateTo) {
      where.endDate = {};
      if (query.endDateFrom) where.endDate.gte = new Date(query.endDateFrom);
      if (query.endDateTo) where.endDate.lte = new Date(query.endDateTo);
    }

    // فلترة العقود التي ستنتهي قريباً
    if (query.expiringWithinDays) {
      const { endDate, status, renewals } = expiringContractsWhere(parseInt(query.expiringWithinDays, 10) || 0);
      Object.assign(where, { endDate, status, renewals });
    }

    const [contracts, total] = await Promise.all([
      prisma.contract.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortField]: sortDirection },
        include: {
          customer: {
            select: {
              id: true,
              customerNumber: true,
              fullName: true,
              phone: true,
              nationalId: true,
              governorate: true,
            },
          },
          contractType: {
            select: {
              id: true,
              name: true,
              code: true,
              icon: true,
            },
          },
          createdBy: {
            select: {
              id: true,
              fullName: true,
            },
          },
        },
      }),
      prisma.contract.count({ where }),
    ]);

    return {
      contracts,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  static async getContractById(id: string) {
    const contract = await prisma.contract.findUnique({
      where: { id },
      include: {
        customer: true,
        contractType: true,
        createdBy: {
          select: {
            id: true,
            fullName: true,
            username: true,
          },
        },
        approvedBy: { select: { fullName: true } },
        renewedFrom: { select: { id: true, contractNumber: true } },
        renewals: {
          where: { deletedAt: null, status: { not: 'CANCELLED' } },
          select: { id: true, contractNumber: true, status: true },
        },
        values: {
          include: {
            field: true,
          },
        },
      },
    });

    if (!contract || contract.deletedAt) {
      throw new Error('العقد غير موجود أو تم حذفه');
    }

    const { termsSnapshot, fieldsSnapshot, values, ...rest } = contract;

    // العقد يُعرض من نسخته الخاصة، ولا يُقرأ النموذج إلا لعقد لا نسخة له
    let terms = termsSnapshot;
    let fields = parseFieldsSnapshot(fieldsSnapshot);
    if (terms === null || fields === null) {
      const storedValues = Object.fromEntries(values.map((v) => [v.field.fieldKey, v.value]));
      const snapshot = buildContractSnapshot(await getDefaultTemplate(contract.contractTypeId), storedValues);
      terms = terms ?? snapshot.termsSnapshot;
      fields = fields ?? parseFieldsSnapshot(snapshot.fieldsSnapshot) ?? [];
    }

    // خريطة بالقيم المسجلة
    const valuesMap: Record<string, string | null> = {};
    fields.forEach((f) => {
      if (f.value !== null) valuesMap[f.fieldKey] = f.value;
    });

    const [installments, attachments] = await Promise.all([
      PaymentService.getSchedule(id),
      AttachmentService.list(id),
    ]);

    return {
      ...rest,
      installments,
      attachments,
      fingerprint: contractFingerprint({ ...rest, termsAndConditions: terms, valuesMap }),
      values,
      termsAndConditions: terms,
      fields: fields.map(({ value, ...f }) => ({
        ...f,
        options: f.options ? JSON.parse(f.options) : [],
        currentValue: value || null,
      })),
      valuesMap,
    };
  }

  static async createContract(data: any, req?: Request) {
    const contractNumber = await generateNextContractNumber();
    const template = await getDefaultTemplate(data.contractTypeId);
    const normalizedValues = validateAndNormalizeContractValues(data.values, template?.fields || []);
    const status = statusOnSave(data.status || 'ACTIVE', await isApprover(req));

    const contract = await prisma.contract.create({
      data: {
        contractNumber,
        contractTypeId: data.contractTypeId,
        customerId: data.customerId,
        createdById: req?.user?.userId || '',
        issueDate: data.issueDate ? new Date(data.issueDate) : new Date(),
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        status,
        ...approvalStamp(status, req),
        totalAmount: Number(data.totalAmount) || 0,
        paymentMethod: data.paymentMethod || 'CASH',
        notes: data.notes || null,
        ...buildContractSnapshot(template, normalizedValues),
      },
    });

    // حفظ القيم الديناميكية للحقول
    if (template) {
      for (const field of template.fields) {
        if (normalizedValues[field.fieldKey] !== undefined) {
          await prisma.contractValue.create({
            data: {
              contractId: contract.id,
              fieldId: field.id,
              value: normalizedValues[field.fieldKey],
            },
          });
        }
      }
    }

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_CREATE',
      entity: 'Contract',
      entityId: contract.id,
      details: { contractNumber: contract.contractNumber, totalAmount: contract.totalAmount },
      req,
    });

    return this.getContractById(contract.id);
  }

  static async updateContract(id: string, data: any, req?: Request) {
    const existing = await prisma.contract.findUnique({
      where: { id },
      include: { values: { include: { field: true } } },
    });

    if (!existing || existing.deletedAt) {
      throw new Error('العقد غير موجود');
    }
    if (existing.status !== 'DRAFT') {
      throw new Error('لا يمكن تعديل العقد إلا إذا كان في حالة المسودة');
    }
    const status = statusOnSave(data.status ?? existing.status, await isApprover(req));

    const targetTypeId = data.contractTypeId || existing.contractTypeId;
    const typeChanged = targetTypeId !== existing.contractTypeId;
    const template = await getDefaultTemplate(targetTypeId);

    // العقد يحتفظ ببنوده وحقوله الأصلية، ولا تُؤخذ نسخة جديدة إلا إذا تغيّر نوعه
    const ownFields = typeChanged ? null : parseFieldsSnapshot(existing.fieldsSnapshot);
    const source =
      ownFields !== null && existing.termsSnapshot !== null
        ? { termsAndConditions: existing.termsSnapshot, fields: ownFields }
        : template;

    const normalizedValues = data.values !== undefined
      ? validateAndNormalizeContractValues(data.values, source?.fields || [])
      : null;

    const currentValues: Record<string, string | null> = {};
    if (!typeChanged) {
      existing.values.forEach((v) => { currentValues[v.field.fieldKey] = v.value; });
      ownFields?.forEach((f) => { currentValues[f.fieldKey] = f.value; });
    }
    const snapshot = buildContractSnapshot(source, normalizedValues ?? currentValues);

    const updated = await prisma.contract.update({
      where: { id },
      data: {
        contractTypeId: data.contractTypeId ?? existing.contractTypeId,
        customerId: data.customerId ?? existing.customerId,
        issueDate: data.issueDate ? new Date(data.issueDate) : existing.issueDate,
        startDate: data.startDate ? new Date(data.startDate) : existing.startDate,
        endDate: data.endDate !== undefined ? (data.endDate ? new Date(data.endDate) : null) : existing.endDate,
        status,
        ...(status !== 'DRAFT' ? { rejectionReason: null } : {}),
        ...approvalStamp(status, req),
        totalAmount: data.totalAmount !== undefined ? Number(data.totalAmount) : existing.totalAmount,
        paymentMethod: data.paymentMethod ?? existing.paymentMethod,
        notes: data.notes !== undefined ? data.notes : existing.notes,
        ...snapshot,
      },
    });

    // تحديث القيم الديناميكية
    if (template && normalizedValues) {
      for (const field of template.fields) {
        if (normalizedValues[field.fieldKey] !== undefined) {
          await prisma.contractValue.upsert({
            where: {
              contractId_fieldId: {
                contractId: id,
                fieldId: field.id,
              },
            },
            update: { value: normalizedValues[field.fieldKey] },
            create: {
              contractId: id,
              fieldId: field.id,
              value: normalizedValues[field.fieldKey],
            },
          });
        }
      }
    }

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_UPDATE',
      entity: 'Contract',
      entityId: id,
      details: { contractNumber: existing.contractNumber, changes: data },
      req,
    });

    return this.getContractById(id);
  }

  static async updateStatus(id: string, status: string, reason?: string | null, req?: Request) {
    const contract = await prisma.contract.findUnique({ where: { id } });
    if (!contract || contract.deletedAt) throw new Error('العقد غير موجود');

    const approver = await isApprover(req);
    if (!canChangeStatus(contract.status, status, approver)) {
      throw new Error(
        status === 'ACTIVE' && !approver
          ? 'اعتماد العقد من صلاحية المدير، أرسله للاعتماد'
          : 'لا يمكن نقل العقد إلى هذه الحالة'
      );
    }

    const wasApproved = isApprovedStatus(contract.status);
    const returned = contract.status === 'PENDING_APPROVAL' && status === 'DRAFT';
    // الشرط على الحالة السابقة يمنع قرارين متعارضين في اللحظة نفسها
    const { count } = await prisma.contract.updateMany({
      where: { id, status: contract.status },
      data: {
        status,
        rejectionReason: returned ? reason || null : null,
        ...(isApprovedStatus(status) && !wasApproved ? approvalStamp(status, req) : {}),
        ...(isApprovedStatus(status) ? {} : { approvedById: null, approvedAt: null }),
      },
    });
    if (count === 0) throw new Error('تغيّرت حالة العقد قبل قليل، حدّث الصفحة');

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_STATUS_CHANGE',
      entity: 'Contract',
      entityId: id,
      details: { previousStatus: contract.status, newStatus: status, reason: reason || undefined },
      req,
    });

    return this.getContractById(id);
  }

  static async isPrintable(id: unknown) {
    if (typeof id !== 'string') return false;
    const contract = await prisma.contract.findUnique({ where: { id }, select: { status: true, deletedAt: true } });
    return !!contract && !contract.deletedAt && isApprovedStatus(contract.status);
  }

  // العقد المجدد ينسخ بنود الأصل وقيمه هو، لا النموذج الحالي، ويبدأ مسودة للمراجعة
  static async renewContract(
    id: string,
    data: { startDate: string; endDate?: string | null; totalAmount: number },
    req?: Request
  ) {
    const original = await prisma.contract.findUnique({
      where: { id },
      include: {
        values: { include: { field: true } },
        renewals: { where: { deletedAt: null, status: { not: 'CANCELLED' } }, select: { contractNumber: true } },
      },
    });
    if (!original || original.deletedAt) throw new Error('العقد غير موجود');
    if (!isApprovedStatus(original.status)) throw new Error('لا يُجدد إلا عقد معتمد أو منتهي');
    if (original.renewals.length > 0) {
      throw new Error(`هذا العقد مجدد بالفعل بالعقد ${original.renewals[0].contractNumber}`);
    }

    const snapshot =
      original.termsSnapshot !== null && original.fieldsSnapshot !== null
        ? { termsSnapshot: original.termsSnapshot, fieldsSnapshot: original.fieldsSnapshot }
        : buildContractSnapshot(
            await getDefaultTemplate(original.contractTypeId),
            Object.fromEntries(original.values.map((v) => [v.field.fieldKey, v.value]))
          );

    const renewed = await prisma.contract.create({
      data: {
        contractNumber: await generateNextContractNumber(),
        contractTypeId: original.contractTypeId,
        customerId: original.customerId,
        createdById: req?.user?.userId || '',
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        status: 'DRAFT',
        totalAmount: data.totalAmount,
        paymentMethod: original.paymentMethod,
        notes: original.notes,
        renewedFromId: original.id,
        ...snapshot,
        values: { create: original.values.map((v) => ({ fieldId: v.fieldId, value: v.value })) },
      },
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_RENEW',
      entity: 'Contract',
      entityId: renewed.id,
      details: { contractNumber: renewed.contractNumber, renewedFrom: original.contractNumber },
      req,
    });
    return this.getContractById(renewed.id);
  }

  static async archiveContract(id: string, req?: Request) {
    const contract = await prisma.contract.findUnique({ where: { id } });
    if (!contract || contract.deletedAt) throw new Error('العقد غير موجود');

    const updated = await prisma.contract.update({
      where: { id },
      data: { isArchived: true },
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_ARCHIVE',
      entity: 'Contract',
      entityId: id,
      details: { contractNumber: contract.contractNumber },
      req,
    });

    return updated;
  }

  static async restoreContract(id: string, req?: Request) {
    const contract = await prisma.contract.findUnique({ where: { id } });
    if (!contract) throw new Error('العقد غير موجود');

    const updated = await prisma.contract.update({
      where: { id },
      data: { isArchived: false, deletedAt: null },
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_RESTORE',
      entity: 'Contract',
      entityId: id,
      details: { contractNumber: contract.contractNumber },
      req,
    });

    return updated;
  }

  static async softDeleteContract(id: string, req?: Request) {
    const contract = await prisma.contract.findUnique({ where: { id } });
    if (!contract) throw new Error('العقد غير موجود');

    const updated = await prisma.contract.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_DELETE_SOFT',
      entity: 'Contract',
      entityId: id,
      details: { contractNumber: contract.contractNumber },
      req,
    });

    return { message: 'تم حذف العقد مؤقتاً بنجاح' };
  }

  // القوائم متداخلة: عقد ينتهي خلال 7 أيام يظهر أيضاً في 15 و30
  static async getExpiringAlerts() {
    const list = (days: number) =>
      prisma.contract.findMany({
        where: expiringContractsWhere(days),
        include: {
          customer: { select: { fullName: true, phone: true } },
          contractType: { select: { name: true, code: true } },
        },
        orderBy: { endDate: 'asc' },
      });
    const [list7, list15, list30] = await Promise.all([list(7), list(15), list(30)]);

    return {
      count7: list7.length,
      count15: list15.length,
      count30: list30.length,
      list7,
      list15,
      list30,
    };
  }
}
