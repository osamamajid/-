export const CONTRACT_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'EXPIRED', 'CANCELLED'] as const;

// ما يستطيعه من لا يملك صلاحية الاعتماد. المدير ينقل بين أي حالتين.
const EMPLOYEE_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['DRAFT', 'CANCELLED'],
  ACTIVE: ['EXPIRED', 'CANCELLED'],
};

export const canChangeStatus = (from: string, to: string, isApprover: boolean): boolean =>
  (CONTRACT_STATUSES as readonly string[]).includes(to) &&
  from !== to &&
  (isApprover || (EMPLOYEE_TRANSITIONS[from] || []).includes(to));

// الحالة عند الحفظ: طلب التفعيل من موظف يتحول إلى طلب اعتماد
export const statusOnSave = (requested: string, isApprover: boolean): string =>
  isApprover || requested === 'DRAFT' ? requested : 'PENDING_APPROVAL';

export const isApprovedStatus = (status: string): boolean => status === 'ACTIVE' || status === 'EXPIRED';
