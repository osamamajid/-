import prisma from '../config/prisma';
import { generateNextContractNumber } from '../utils/contractNumber.utils';
import { AuditService } from './audit.service';
import { Request } from 'express';
import { validateAndNormalizeContractValues } from '../utils/contractValue.utils';
import { buildContractSnapshot, getDefaultTemplate, parseFieldsSnapshot } from '../utils/contractSnapshot.utils';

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
      const days = parseInt(query.expiringWithinDays, 10);
      const now = new Date();
      const futureDate = new Date();
      futureDate.setDate(now.getDate() + days);

      where.endDate = {
        gte: now,
        lte: futureDate,
      };
      where.status = 'ACTIVE';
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

    return {
      ...rest,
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

    const contract = await prisma.contract.create({
      data: {
        contractNumber,
        contractTypeId: data.contractTypeId,
        customerId: data.customerId,
        createdById: req?.user?.userId || '',
        issueDate: data.issueDate ? new Date(data.issueDate) : new Date(),
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        status: data.status || 'ACTIVE',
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
        status: data.status ?? existing.status,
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

  static async updateStatus(id: string, status: string, req?: Request) {
    const contract = await prisma.contract.findUnique({ where: { id } });
    if (!contract || contract.deletedAt) throw new Error('العقد غير موجود');

    const updated = await prisma.contract.update({
      where: { id },
      data: { status },
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'CONTRACT_STATUS_CHANGE',
      entity: 'Contract',
      entityId: id,
      details: { previousStatus: contract.status, newStatus: status },
      req,
    });

    return updated;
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

  static async getExpiringAlerts() {
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const baseWhere = {
      deletedAt: null,
      isArchived: false,
      status: 'ACTIVE',
    };

    const [expiring7Days, expiring15Days, expiring30Days] = await Promise.all([
      prisma.contract.findMany({
        where: {
          ...baseWhere,
          endDate: { gte: now, lte: in7Days },
        },
        include: {
          customer: { select: { fullName: true, phone: true } },
          contractType: { select: { name: true, code: true } },
        },
        orderBy: { endDate: 'asc' },
      }),
      prisma.contract.findMany({
        where: {
          ...baseWhere,
          endDate: { gte: now, lte: in15Days },
        },
        include: {
          customer: { select: { fullName: true, phone: true } },
          contractType: { select: { name: true, code: true } },
        },
        orderBy: { endDate: 'asc' },
      }),
      prisma.contract.findMany({
        where: {
          ...baseWhere,
          endDate: { gte: now, lte: in30Days },
        },
        include: {
          customer: { select: { fullName: true, phone: true } },
          contractType: { select: { name: true, code: true } },
        },
        orderBy: { endDate: 'asc' },
      }),
    ]);

    return {
      count7: expiring7Days.length,
      count15: expiring15Days.length,
      count30: expiring30Days.length,
      list7: expiring7Days,
      list15: expiring15Days,
      list30: expiring30Days,
    };
  }
}
