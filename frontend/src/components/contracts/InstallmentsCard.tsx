import React, { useState } from 'react';
import { CalendarPlus, Plus, Trash2, Wallet } from 'lucide-react';
import api from '../../config/api';
import { Contract, Installment } from '../../types/contract.types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { addMonths, dayOf, todayInOffice } from '../../utils/dates';
import { formatCurrency, formatDate, getInstallmentBadge, getPaymentMethodLabel } from '../../utils/formatters';
import { isApproved } from '../../utils/contractStatus';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

interface Props {
  contract: Contract;
  onChange: (installments: Installment[]) => void;
}

const round = (n: number) => Math.round(n * 100) / 100;

// تقسيم متساوٍ، والقسط الأخير يحمل فرق التقريب فيبقى المجموع مطابقاً لقيمة العقد
const buildRows = (total: number, count: number, firstDate: string, everyMonths: number) => {
  // قيمة صحيحة تعطي أقساطاً صحيحة بلا كسور
  const unit = Number.isInteger(total) && total >= count ? 1 : 100;
  const share = Math.floor((total / count) * unit) / unit;
  return Array.from({ length: count }, (_, i) => ({
    dueDate: addMonths(firstDate, i * everyMonths),
    amount: i === count - 1 ? round(total - share * (count - 1)) : share,
  }));
};

export const InstallmentsCard: React.FC<Props> = ({ contract, onChange }) => {
  const { hasPermission } = useAuth();
  const { success, error } = useToast();
  const installments = contract.installments || [];
  const activePayments = installments.flatMap((i) => i.payments).filter((p) => !p.voidedAt);
  const canEdit = hasPermission('contracts:edit') && contract.status !== 'CANCELLED';

  const [rows, setRows] = useState<{ dueDate: string; amount: number }[] | null>(null);
  const [count, setCount] = useState(12);
  const [everyMonths, setEveryMonths] = useState(1);
  const [firstDate, setFirstDate] = useState(dayOf(contract.startDate));
  const [paying, setPaying] = useState<Installment | null>(null);
  const [payment, setPayment] = useState({ amount: 0, paidAt: '', method: 'CASH', note: '' });
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const paid = round(installments.reduce((sum, i) => sum + i.paidAmount, 0));
  const overdue = round(installments.filter((i) => i.state === 'OVERDUE').reduce((sum, i) => sum + i.remaining, 0));
  const scheduled = round(installments.reduce((sum, i) => sum + i.amount, 0));
  const rowsTotal = round((rows || []).reduce((sum, r) => sum + (r.amount || 0), 0));

  const save = async (request: () => Promise<any>, message: string, close: () => void) => {
    setIsSaving(true);
    try {
      const res = await request();
      onChange(res.data.data);
      success(message);
      close();
    } catch (err: any) {
      const data = err.response?.data;
      error(data?.errors?.[0]?.message || data?.message || 'تعذر حفظ التغيير');
    } finally {
      setIsSaving(false);
    }
  };

  const openSchedule = () => {
    const isValid = count >= 1 && firstDate;
    setRows(
      installments.length > 0
        ? installments.map((i) => ({ dueDate: dayOf(i.dueDate), amount: i.amount }))
        : isValid
          ? buildRows(contract.totalAmount, count, firstDate, everyMonths)
          : []
    );
  };

  const openPayment = (installment: Installment) => {
    setPaying(installment);
    setPayment({
      amount: installment.remaining,
      paidAt: todayInOffice(),
      method: contract.paymentMethod === 'INSTALLMENT' ? 'CASH' : contract.paymentMethod,
      note: '',
    });
  };

  const setRow = (index: number, change: Partial<{ dueDate: string; amount: number }>) =>
    setRows((prev) => prev && prev.map((r, i) => (i === index ? { ...r, ...change } : r)));

  return (
    <Card
      title="الدفعات والأقساط"
      subtitle={installments.length ? `عدد الأقساط: ${installments.length}` : 'لم يوضع جدول دفعات لهذا العقد'}
      action={
        canEdit && activePayments.length === 0 && contract.totalAmount > 0 ? (
          <Button variant="outline" size="sm" onClick={openSchedule} icon={<CalendarPlus className="w-4 h-4" />}>
            {installments.length ? 'تعديل الجدول' : 'إنشاء جدول الدفعات'}
          </Button>
        ) : undefined
      }
    >
      {installments.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 text-xs">
            <div className="p-3 rounded-xl bg-success-50 border border-success-200">
              <span className="text-slate-600 block">المدفوع</span>
              <span className="font-black text-success-800">{formatCurrency(paid)}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-600 block">المتبقي</span>
              <span className="font-black text-slate-900">{formatCurrency(round(scheduled - paid))}</span>
            </div>
            <div className="p-3 rounded-xl bg-danger-50 border border-danger-200">
              <span className="text-slate-600 block">المتأخر</span>
              <span className="font-black text-danger-700">{formatCurrency(overdue)}</span>
            </div>
          </div>
          {scheduled !== round(contract.totalAmount) && (
            <p className="mb-4 p-3 rounded-xl bg-warning-50 border border-warning-200 text-xs text-warning-900">
              مجموع الجدول {formatCurrency(scheduled)} لا يساوي قيمة العقد الحالية. عدّل الجدول ليطابقها.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold bg-slate-50/50">
                  <th className="py-3 px-3">القسط</th>
                  <th className="py-3 px-3">الاستحقاق</th>
                  <th className="py-3 px-3">المبلغ</th>
                  <th className="py-3 px-3">المتبقي</th>
                  <th className="py-3 px-3">الحالة</th>
                  <th className="py-3 px-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {installments.map((i) => {
                  const badge = getInstallmentBadge(i.state);
                  return (
                    <React.Fragment key={i.id}>
                      <tr>
                        <td className="py-3 px-3 font-bold">{i.sequence}</td>
                        <td className="py-3 px-3">{formatDate(i.dueDate)}</td>
                        <td className="py-3 px-3 font-bold">{formatCurrency(i.amount)}</td>
                        <td className="py-3 px-3">{formatCurrency(i.remaining)}</td>
                        <td className="py-3 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded-full font-bold border text-[10px] ${badge.className}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-left">
                          {canEdit && isApproved(contract.status) && i.state !== 'PAID' && (
                            <Button size="sm" variant="outline" onClick={() => openPayment(i)} icon={<Wallet className="w-3.5 h-3.5" />}>
                              تسجيل دفعة
                            </Button>
                          )}
                        </td>
                      </tr>
                      {i.payments.map((p) => (
                        <tr key={p.id} className="bg-slate-50/60 text-[11px] text-slate-600">
                          <td></td>
                          <td className="py-2 px-3" colSpan={4}>
                            <span className={p.voidedAt ? 'line-through text-slate-400' : ''}>
                              دُفع {formatCurrency(p.amount)} في {formatDate(p.paidAt)} • {getPaymentMethodLabel(p.method)}
                              {p.receivedBy && ` • سجّلها ${p.receivedBy.fullName}`}
                              {p.note && ` • ${p.note}`}
                            </span>
                            {p.voidedAt && <span className="text-danger-600 font-bold"> ملغاة: {p.voidReason}</span>}
                          </td>
                          <td className="py-2 px-3 text-left">
                            {!p.voidedAt && hasPermission('contracts:approve') && (
                              <button
                                type="button"
                                onClick={() => { setVoidingId(p.id); setVoidReason(''); }}
                                className="text-danger-600 hover:text-danger-800 font-bold"
                              >
                                إلغاء الدفعة
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {installments.length === 0 && (
        <p className="text-xs text-slate-500">
          أنشئ جدولاً ليظهر المدفوع والمتأخر هنا، وتصلك تذكيرات المواعيد.
        </p>
      )}

      <Modal isOpen={!!rows} onClose={() => setRows(null)} title="جدول الدفعات" maxWidth="2xl">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <Input label="عدد الأقساط" type="number" min={1} max={120} value={count}
              onChange={(e) => setCount(Math.min(120, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} />
            <Select label="التكرار" value={String(everyMonths)} onChange={(e) => setEveryMonths(Number(e.target.value))}
              options={[
                { value: '1', label: 'كل شهر' },
                { value: '3', label: 'كل 3 أشهر' },
                { value: '6', label: 'كل 6 أشهر' },
                { value: '12', label: 'كل سنة' },
              ]} />
            <Input label="أول استحقاق" type="date" value={firstDate} onChange={(e) => setFirstDate(e.target.value)} />
            <Button type="button" variant="secondary" disabled={!firstDate}
              onClick={() => setRows(buildRows(contract.totalAmount, count, firstDate, everyMonths))}>
              توزيع بالتساوي
            </Button>
          </div>
          <div className="max-h-[45vh] overflow-y-auto space-y-2">
            {(rows || []).map((r, index) => (
              <div key={index} className="flex items-center gap-2">
                <span className="w-7 text-xs font-bold text-slate-500 shrink-0">{index + 1}</span>
                <Input type="date" aria-label={`تاريخ القسط ${index + 1}`} value={r.dueDate} onChange={(e) => setRow(index, { dueDate: e.target.value })} />
                <Input type="number" aria-label={`مبلغ القسط ${index + 1}`} min={0} step="0.01" value={r.amount || ''} onChange={(e) => setRow(index, { amount: Number(e.target.value) })} />
                <button type="button" title="حذف القسط" onClick={() => setRows((prev) => prev && prev.filter((_, i) => i !== index))}
                  className="p-2 text-slate-400 hover:text-danger-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          <Button type="button" variant="ghost" size="sm" icon={<Plus className="w-4 h-4" />}
            onClick={() => setRows((prev) => [...(prev || []), {
              dueDate: prev?.length ? addMonths(prev[prev.length - 1].dueDate || firstDate, everyMonths) : firstDate,
              amount: Math.max(0, round(contract.totalAmount - rowsTotal)),
            }])}>
            إضافة قسط
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <p className={`text-xs font-bold ${rowsTotal === round(contract.totalAmount) ? 'text-success-700' : 'text-danger-600'}`}>
              المجموع {formatCurrency(rowsTotal)} من {formatCurrency(contract.totalAmount)}
            </p>
            <Button type="button" isLoading={isSaving} disabled={!rows?.length || rowsTotal !== round(contract.totalAmount)}
              onClick={() => save(() => api.put(`/contracts/${contract.id}/installments`, { installments: rows }), 'تم حفظ جدول الدفعات', () => setRows(null))}>
              حفظ الجدول
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!paying} onClose={() => setPaying(null)} title={`تسجيل دفعة على القسط ${paying?.sequence ?? ''}`} maxWidth="md">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          save(() => api.post(`/payments/installments/${paying!.id}/payments`, payment), 'تم تسجيل الدفعة', () => setPaying(null));
        }}>
          <Input label="المبلغ المستلم" type="number" required min={0.01} step="0.01" max={paying?.remaining} value={payment.amount || ''}
            onChange={(e) => setPayment({ ...payment, amount: Number(e.target.value) })}
            helperText={`المتبقي على هذا القسط ${formatCurrency(paying?.remaining || 0)}`} />
          <Input label="تاريخ الدفع" type="date" required max={todayInOffice()} value={payment.paidAt}
            onChange={(e) => setPayment({ ...payment, paidAt: e.target.value })} />
          <Select label="طريقة الدفع" value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}
            options={['CASH', 'BANK_TRANSFER', 'CHEQUE'].map((value) => ({ value, label: getPaymentMethodLabel(value) }))} />
          <Input label="ملاحظة (اختياري)" value={payment.note} maxLength={500}
            onChange={(e) => setPayment({ ...payment, note: e.target.value })} />
          <Button type="submit" isLoading={isSaving} className="w-full">تسجيل الدفعة</Button>
        </form>
      </Modal>

      <Modal isOpen={!!voidingId} onClose={() => setVoidingId(null)} title="إلغاء دفعة مسجلة" maxWidth="sm">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          save(() => api.post(`/payments/${voidingId}/void`, { reason: voidReason }), 'تم إلغاء الدفعة', () => setVoidingId(null));
        }}>
          <Input label="سبب الإلغاء" required minLength={3} maxLength={500} value={voidReason} onChange={(e) => setVoidReason(e.target.value)}
            helperText="تبقى الدفعة ظاهرة مع سبب إلغائها" />
          <Button type="submit" variant="danger" isLoading={isSaving} className="w-full">إلغاء الدفعة</Button>
        </form>
      </Modal>
    </Card>
  );
};
