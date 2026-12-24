import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import api from '../../config/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { BrandMark } from '../../components/ui/BrandMark';
import { formatCurrency, formatDate, getStatusBadge } from '../../utils/formatters';

interface VerifiedContract {
  contractNumber: string;
  typeName: string;
  companyName: string | null;
  customerName: string;
  customerIdEnding: string | null;
  issueDate: string;
  startDate: string;
  endDate: string | null;
  totalAmount: number;
  currency: string;
  status: string;
  isApproved: boolean;
  matches: boolean | null;
  installments: { sequence: number; dueDate: string; amount: number }[];
}

const verdictOf = (c: VerifiedContract) => {
  if (!c.isApproved) {
    return { tone: 'danger', title: 'هذا العقد غير سارٍ', text: `حالته المحفوظة: ${getStatusBadge(c.status).label}.` };
  }
  if (c.matches === false) {
    return {
      tone: 'warning',
      title: 'النسخة المطبوعة لا تطابق المحفوظة',
      text: 'تغيّرت بيانات العقد بعد طباعة هذه النسخة. اطلب نسخة حديثة من الجهة المصدرة.',
    };
  }
  return {
    tone: 'success',
    title: c.matches ? 'العقد محفوظ ولم يتغير منذ طباعته' : 'العقد محفوظ في النظام',
    text: 'قارن البيانات أدناه بالورقة التي معك. إذا اختلف أي منها فالورقة معدّلة.',
  };
};

const TONES: Record<string, { box: string; icon: React.ReactNode }> = {
  success: { box: 'bg-success-50 border-success-300 text-success-900', icon: <CheckCircle2 className="w-8 h-8 text-success-600 shrink-0" /> },
  warning: { box: 'bg-warning-50 border-warning-300 text-warning-900', icon: <AlertTriangle className="w-8 h-8 text-warning-600 shrink-0" /> },
  danger: { box: 'bg-danger-50 border-danger-300 text-danger-900', icon: <XCircle className="w-8 h-8 text-danger-600 shrink-0" /> },
};

const Verdict: React.FC<{ tone: string; title: string; text: string }> = ({ tone, title, text }) => (
  <div className={`flex items-start gap-3 p-4 rounded-2xl border ${TONES[tone].box}`}>
    {TONES[tone].icon}
    <div>
      <h1 className="text-base font-black">{title}</h1>
      <p className="text-xs mt-1 leading-relaxed">{text}</p>
    </div>
  </div>
);

export const VerifyPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const printed = params.get('h');
  const [contract, setContract] = useState<VerifiedContract | null>(null);
  const [failure, setFailure] = useState<'NOT_FOUND' | 'OFFLINE' | null>(null);

  useEffect(() => {
    api
      .get(`/verify/${encodeURIComponent(token || '')}`, { params: { h: printed || undefined } })
      .then((res) => setContract(res.data.data))
      .catch((err) => setFailure(err.response?.status === 404 ? 'NOT_FOUND' : 'OFFLINE'));
  }, [token, printed]);

  const rows: [string, React.ReactNode][] = contract
    ? [
        ['رقم العقد', contract.contractNumber],
        ['نوع العقد', contract.typeName],
        ['الطرف الأول', contract.companyName || '—'],
        ['الطرف الثاني', contract.customerName],
        ['آخر 3 أرقام من هوية الطرف الثاني', contract.customerIdEnding || '—'],
        ['تاريخ التحرير', formatDate(contract.issueDate)],
        ['البداية', formatDate(contract.startDate)],
        ['الانتهاء', contract.endDate ? formatDate(contract.endDate) : 'غير محدد'],
        ['القيمة', formatCurrency(contract.totalAmount, contract.currency)],
        ['الحالة', getStatusBadge(contract.status).label],
      ]
    : [];

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="max-w-lg mx-auto space-y-4">
        <p className="flex items-center justify-center gap-2 text-sm font-black text-brand-800">
          <BrandMark className="h-8" /> مِيثَاق • التحقق من عقد
        </p>
        {!contract && !failure && <LoadingSpinner message="جاري البحث عن العقد..." />}
        {failure === 'NOT_FOUND' && <Verdict tone="danger" title="لا يوجد عقد بهذا الرمز" text="الرمز غير صحيح أو حُذف العقد. لا تعتمد على هذه الورقة قبل مراجعة الجهة المصدرة." />}
        {failure === 'OFFLINE' && <Verdict tone="warning" title="تعذر التحقق الآن" text="لم نتمكن من الاتصال بالنظام. أعد المحاولة بعد قليل." />}
        {contract && (
          <>
            <Verdict {...verdictOf(contract)} />
            <dl className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 px-4 py-3">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-bold text-slate-900 text-left">{value}</dd>
                </div>
              ))}
            </dl>
            {contract.installments.length > 0 && (
              <section className="bg-white rounded-2xl border border-slate-200 p-4 text-sm">
                <h2 className="font-bold mb-2">جدول الدفعات المحفوظ</h2>
                <ul className="divide-y divide-slate-100">
                  {contract.installments.map((i) => (
                    <li key={i.sequence} className="flex justify-between py-2">
                      <span>{i.sequence}. {formatDate(i.dueDate)}</span>
                      <span className="font-bold">{formatCurrency(i.amount, contract.currency)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
};
