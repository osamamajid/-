import { Prisma } from '@prisma/client';
import { addDays, startOfOfficeDay } from './date.utils';

// تعريف واحد لـ«قريب من الانتهاء» تستعمله اللوحة والجرس والقائمة والتذكيرات.
// يشمل العقد المنتهي اليوم، ويستثني ما جُدّد فعلاً.
export const expiringContractsWhere = (days: number): Prisma.ContractWhereInput => {
  const today = startOfOfficeDay();
  return {
    deletedAt: null,
    isArchived: false,
    status: 'ACTIVE',
    endDate: { gte: today, lt: addDays(today, days + 1) },
    renewals: { none: { deletedAt: null, status: { not: 'CANCELLED' } } },
  };
};

// العقود التي تُطالَب دفعاتها: المعتمدة، وما انتهت مدته وبقي عليه مبلغ
export const collectibleContractsWhere: Prisma.ContractWhereInput = {
  deletedAt: null,
  status: { in: ['ACTIVE', 'EXPIRED'] },
};
