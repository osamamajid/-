import { ContractStatus } from '../types/contract.types';
import { getStatusBadge } from './formatters';

export const CONTRACT_STATUSES: ContractStatus[] = ['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'EXPIRED', 'CANCELLED'];

// مطابق لقواعد الخادم في contractStatus.utils: ما يستطيعه من لا يملك صلاحية الاعتماد
const EMPLOYEE_TRANSITIONS: Partial<Record<ContractStatus, ContractStatus[]>> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['DRAFT', 'CANCELLED'],
  ACTIVE: ['EXPIRED', 'CANCELLED'],
};

export const statusOptions = (current: ContractStatus, canApprove: boolean) =>
  (canApprove ? CONTRACT_STATUSES : [current, ...(EMPLOYEE_TRANSITIONS[current] || [])]).map((value) => ({
    value,
    label: getStatusBadge(value).label,
  }));

export const isApproved = (status: string) => status === 'ACTIVE' || status === 'EXPIRED';
