import { createHash } from 'crypto';

interface FingerprintSource {
  contractNumber: string;
  contractTypeId: string;
  customer: { fullName: string; nationalId: string | null };
  issueDate: Date;
  startDate: Date;
  endDate: Date | null;
  totalAmount: number;
  paymentMethod: string;
  notes: string | null;
  termsAndConditions: string | null;
  valuesMap: Record<string, string | null>;
}

// بصمة ما يُطبع في الوثيقة. جدول الدفعات خارجها لأنه قد يُضاف بعد التوقيع،
// لذلك تعرضه صفحة التحقق للمقارنة.
export const contractFingerprint = (c: FingerprintSource): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        c.contractNumber,
        c.contractTypeId,
        c.customer.fullName,
        c.customer.nationalId,
        c.issueDate,
        c.startDate,
        c.endDate,
        c.totalAmount,
        c.paymentMethod,
        c.notes || '',
        c.termsAndConditions || '',
        Object.entries(c.valuesMap).sort(([a], [b]) => (a < b ? -1 : 1)),
      ])
    )
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
