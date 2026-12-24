import { Customer } from './customer.types';

export type ContractStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export interface ContractField {
  id: string;
  templateId: string;
  fieldKey: string;
  label: string;
  fieldType: 'TEXT' | 'NUMBER' | 'DATE' | 'SELECT' | 'TEXTAREA' | 'CHECKBOX';
  isRequired: boolean;
  options?: string[];
  section: 'parties' | 'details' | 'financial' | 'terms';
  orderIndex: number;
  placeholder?: string | null;
  currentValue?: string | null;
}

export interface ContractType {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  icon?: string | null;
  isActive: boolean;
  templateId?: string;
  termsAndConditions?: string;
  fieldsCount?: number;
  fields?: ContractField[];
  contractsCount?: number;
}

export interface Contract {
  id: string;
  contractNumber: string;
  contractTypeId: string;
  contractType?: ContractType;
  customerId: string;
  customer?: Customer;
  createdById: string;
  createdBy?: {
    id: string;
    fullName: string;
    username: string;
  };
  issueDate: string;
  startDate: string;
  endDate?: string | null;
  status: ContractStatus;
  totalAmount: number;
  paymentMethod: string;
  notes?: string | null;
  isArchived: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  fields?: ContractField[];
  valuesMap?: Record<string, string | null>;
  termsAndConditions?: string;
  verifyToken?: string;
  fingerprint?: string;
  approvedBy?: { fullName: string } | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  renewedFrom?: { id: string; contractNumber: string } | null;
  renewals?: { id: string; contractNumber: string; status: ContractStatus }[];
  installments?: Installment[];
  attachments?: Attachment[];
}

export interface Payment {
  id: string;
  amount: number;
  paidAt: string;
  method: string;
  note?: string | null;
  receivedBy?: { fullName: string } | null;
  voidedAt?: string | null;
  voidReason?: string | null;
}

export interface Installment {
  id: string;
  sequence: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  state: 'PAID' | 'OVERDUE' | 'PARTIAL' | 'PENDING';
  payments: Payment[];
}

export interface Attachment {
  id: string;
  kind: 'IDENTITY' | 'SIGNED_COPY' | 'OTHER';
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface FollowUpContract {
  id: string;
  contractNumber: string;
  endDate: string | null;
  customer: { fullName: string; phone: string };
  contractType: { name: string };
}

export type FollowUpInstallment = Installment & { contract: FollowUpContract; lastReminderAt: string | null };

export interface FollowUp {
  overdue: FollowUpInstallment[];
  upcoming: FollowUpInstallment[];
  expiring: (FollowUpContract & { lastReminderAt: string | null })[];
  totals: { overdue: number; upcoming: number; collectedThisMonth: number };
}

export interface ExpiringAlerts {
  count7: number;
  count15: number;
  count30: number;
  list7: Contract[];
  list15: Contract[];
  list30: Contract[];
}
