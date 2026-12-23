import prisma from '../config/prisma';

export interface SnapshotField {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: string;
  isRequired: boolean;
  options: string | null;
  section: string;
  orderIndex: number;
  placeholder: string | null;
  value: string | null;
}

type TemplateFieldLike = Omit<SnapshotField, 'value'>;

export const getDefaultTemplate = (contractTypeId: string) =>
  prisma.contractTemplate.findFirst({
    where: { contractTypeId, isDefault: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { fields: { orderBy: { orderIndex: 'asc' } } },
  });

// نسخة العقد الخاصة من البنود والحقول، فلا يغيّره أي تعديل لاحق على النموذج
export const buildContractSnapshot = (
  template: { termsAndConditions: string | null; fields: TemplateFieldLike[] } | null,
  values: Record<string, string | null | undefined>
) => {
  const fields: SnapshotField[] = (template?.fields || []).map((f) => ({
    id: f.id,
    fieldKey: f.fieldKey,
    label: f.label,
    fieldType: f.fieldType,
    isRequired: f.isRequired,
    options: f.options,
    section: f.section,
    orderIndex: f.orderIndex,
    placeholder: f.placeholder,
    value: values[f.fieldKey] ?? null,
  }));

  return {
    termsSnapshot: template?.termsAndConditions || '',
    fieldsSnapshot: JSON.stringify(fields),
  };
};

export const parseFieldsSnapshot = (snapshot: string | null): SnapshotField[] | null =>
  snapshot ? JSON.parse(snapshot) : null;
