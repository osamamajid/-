import { formatCurrency, formatDate } from './formatters';

// يحوّل الرقم العراقي المحلي (07...) إلى الصيغة الدولية
export const toWhatsAppNumber = (phone?: string | null): string | null => {
  const latin = (phone || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  let digits = latin.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^07\d{9}$/.test(digits)) digits = `964${digits.slice(1)}`;
  else if (/^7\d{9}$/.test(digits)) digits = `964${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
};

export const whatsappLink = (phone: string | null | undefined, text: string): string | null => {
  const number = toWhatsAppNumber(phone);
  return number && `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
};

interface Party {
  customerName: string;
  contractNumber: string;
  companyName?: string;
}

const signature = (companyName?: string) => (companyName ? `\n${companyName}` : '');

export const installmentMessage = (
  p: Party & { amount: number; currency?: string; dueDate: string; isOverdue: boolean }
) =>
  `السلام عليكم ${p.customerName}،\n` +
  (p.isOverdue
    ? `نذكركم بأن القسط المستحق بتاريخ ${formatDate(p.dueDate)} على العقد ${p.contractNumber} لم يُسدد بعد.`
    : `نذكركم بموعد القسط المستحق بتاريخ ${formatDate(p.dueDate)} على العقد ${p.contractNumber}.`) +
  `\nالمبلغ المتبقي: ${formatCurrency(p.amount, p.currency)}.\nإذا سددتم المبلغ فنرجو تجاهل هذه الرسالة.` +
  signature(p.companyName);

export const expiryMessage = (p: Party & { endDate: string }) =>
  `السلام عليكم ${p.customerName}،\nنذكركم بأن العقد ${p.contractNumber} ينتهي بتاريخ ${formatDate(p.endDate)}.\nنرجو التواصل معنا إذا رغبتم في التجديد.` +
  signature(p.companyName);
