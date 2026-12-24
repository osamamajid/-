import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, Wallet } from 'lucide-react';
import api from '../../config/api';
import { FollowUp, FollowUpContract, FollowUpInstallment } from '../../types/contract.types';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { expiryMessage, installmentMessage, whatsappLink } from '../../utils/whatsapp';

export const FollowUpPage: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { error } = useToast();
  const [data, setData] = useState<FollowUp | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [followUp, setRes] = await Promise.all([api.get('/payments/follow-up'), api.get('/settings')]);
      setData(followUp.data.data);
      setSettings(setRes.data.data.settingsMap);
    } catch {
      error('فشل جلب قائمة المتابعة');
    } finally {
      setIsLoading(false);
    }
  }, [error]);

  useEffect(() => { load(); }, [load]);

  if (isLoading) return <LoadingSpinner message="جاري جلب الدفعات والتذكيرات..." size="lg" />;
  if (!data) return <p className="text-center py-20 text-sm text-slate-600">تعذر جلب البيانات. حدّث الصفحة.</p>;

  const reminder = (kind: 'INSTALLMENT' | 'EXPIRY', id: string, phone: string, text: string, last: string | null) => {
    if (!hasPermission('contracts:edit')) return null;
    const link = whatsappLink(phone, text);
    if (!link) return <span className="text-[11px] text-danger-600">رقم الهاتف غير صالح لواتساب</span>;
    return (
      <div className="flex flex-col items-end gap-1">
        <a href={link} target="_blank" rel="noopener noreferrer"
          onClick={() => api.post('/payments/reminders', { kind, targetId: id }).then(load).catch(() => {})}
          className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white">
          <MessageCircle className="w-3.5 h-3.5" /> تذكير واتساب
        </a>
        {last && <span className="text-[10px] text-slate-500">آخر تذكير {formatDate(last)}</span>}
      </div>
    );
  };

  const row = (id: string, contract: FollowUpContract, detail: React.ReactNode, action: React.ReactNode) => (
    <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <button type="button" onClick={() => navigate(`/contracts/${contract.id}`)} className="text-right">
        <span className="block text-sm font-bold text-slate-900">{contract.customer.fullName}</span>
        <span className="block text-[11px] text-slate-500">{contract.contractNumber} • {contract.contractType.name}</span>
        <span className="block text-xs text-slate-700 mt-0.5">{detail}</span>
      </button>
      {action}
    </li>
  );

  const installmentRows = (items: FollowUpInstallment[], isOverdue: boolean) =>
    items.map((i) =>
      row(
        i.id,
        i.contract,
        <>القسط {i.sequence}: <b>{formatCurrency(i.remaining)}</b> {isOverdue ? 'منذ' : 'في'} {formatDate(i.dueDate)}</>,
        reminder('INSTALLMENT', i.id, i.contract.customer.phone, installmentMessage({
          customerName: i.contract.customer.fullName,
          contractNumber: i.contract.contractNumber,
          companyName: settings.company_name,
          currency: settings.default_currency,
          amount: i.remaining,
          dueDate: i.dueDate,
          isOverdue,
        }), i.lastReminderAt)
      )
    );

  const section = (title: string, subtitle: string, rows: React.ReactNode[], empty: string) => (
    <Card title={`${title} (${rows.length})`} subtitle={subtitle}>
      {rows.length ? <ul className="divide-y divide-slate-100 -my-3">{rows}</ul> : <p className="text-xs text-slate-500">{empty}</p>}
    </Card>
  );

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
            <Wallet className="w-7 h-7 text-brand-600" /> الدفعات والتذكيرات
          </h1>
          <p className="text-xs text-slate-500 mt-1">زر التذكير يفتح واتساب برسالة جاهزة، وأنت من يرسلها.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load}>تحديث</Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card bodyClassName="p-4"><p className="text-xs text-slate-500">متأخر</p><p className="text-lg font-black text-danger-700">{formatCurrency(data.totals.overdue)}</p></Card>
        <Card bodyClassName="p-4"><p className="text-xs text-slate-500">مستحق خلال 7 أيام</p><p className="text-lg font-black text-warning-700">{formatCurrency(data.totals.upcoming)}</p></Card>
        <Card bodyClassName="p-4"><p className="text-xs text-slate-500">محصّل هذا الشهر</p><p className="text-lg font-black text-success-700">{formatCurrency(data.totals.collectedThisMonth)}</p></Card>
      </div>
      {section('أقساط متأخرة', 'الأقدم أولاً', installmentRows(data.overdue, true), 'لا توجد أقساط متأخرة.')}
      {section('أقساط قريبة', 'تستحق خلال 7 أيام', installmentRows(data.upcoming, false), 'لا توجد أقساط تستحق خلال 7 أيام.')}
      {section('عقود تقترب من الانتهاء', 'خلال 30 يوماً ولم تُجدد', data.expiring.map((c) =>
        row(c.id, c, <>ينتهي في {formatDate(c.endDate)}</>, reminder('EXPIRY', c.id, c.customer.phone, expiryMessage({
          customerName: c.customer.fullName,
          contractNumber: c.contractNumber,
          companyName: settings.company_name,
          endDate: c.endDate!,
        }), c.lastReminderAt))
      ), 'لا توجد عقود تنتهي خلال 30 يوماً.')}
    </div>
  );
};
