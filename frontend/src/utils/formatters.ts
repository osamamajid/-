export const formatCurrency = (amount: number, currency: string = 'IQD'): string => {
  const normalizedCurrency = currency?.toUpperCase?.() || 'IQD';
  const labels: Record<string, string> = {
    IQD: 'دينار عراقي',
    USD: 'دولار أمريكي',
    USDOLLAR: 'دولار أمريكي',
  };

  const label = labels[normalizedCurrency] || currency || 'دينار عراقي';
  if (isNaN(amount)) return `0 ${label}`;
  return `${new Intl.NumberFormat('ar-IQ').format(amount)} ${label}`;
};

export const formatDate = (dateString?: string | null): string => {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(d);
  } catch {
    return dateString;
  }
};

export const formatDateShort = (dateString?: string | null): string => {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '—';
    return d.toISOString().split('T')[0];
  } catch {
    return dateString;
  }
};

export const getStatusBadge = (status: string) => {
  switch (status) {
    case 'ACTIVE':
      return { label: 'فعال', className: 'bg-success-50 text-success-700 border-success-200' };
    case 'DRAFT':
      return { label: 'مسودة', className: 'bg-warning-50 text-warning-700 border-warning-200' };
    case 'PENDING_APPROVAL':
      return { label: 'بانتظار الاعتماد', className: 'bg-info-50 text-info-700 border-info-200' };
    case 'EXPIRED':
      return { label: 'منتهي', className: 'bg-danger-50 text-danger-700 border-danger-200' };
    case 'CANCELLED':
      return { label: 'ملغي', className: 'bg-slate-100 text-slate-700 border-slate-300' };
    default:
      return { label: status, className: 'bg-slate-50 text-slate-600 border-slate-200' };
  }
};

export const getInstallmentBadge = (state: string) => {
  switch (state) {
    case 'PAID':
      return { label: 'مدفوع', className: 'bg-success-50 text-success-700 border-success-200' };
    case 'OVERDUE':
      return { label: 'متأخر', className: 'bg-danger-50 text-danger-700 border-danger-200' };
    case 'PARTIAL':
      return { label: 'مدفوع جزئياً', className: 'bg-warning-50 text-warning-700 border-warning-200' };
    default:
      return { label: 'قادم', className: 'bg-slate-50 text-slate-600 border-slate-200' };
  }
};

export const getPaymentMethodLabel = (method: string): string => {
  switch (method) {
    case 'CASH':
      return 'نقداً';
    case 'BANK_TRANSFER':
      return 'تحويل بنكي';
    case 'CHEQUE':
      return 'شيك مصدق';
    case 'INSTALLMENT':
      return 'أقساط دورية';
    default:
      return method;
  }
};
