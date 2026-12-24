import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../config/api';
import { Contract } from '../../types/contract.types';
import { useToast } from '../../context/ToastContext';
import { addDays, addMonths, dayOf, todayInOffice } from '../../utils/dates';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface Props {
  contract: Contract;
  isOpen: boolean;
  onClose: () => void;
}

// يبدأ العقد الجديد بعد نهاية القديم بيوم، وبالمدة نفسها
const suggestDates = (contract: Contract) => {
  const start = dayOf(contract.startDate);
  const end = dayOf(contract.endDate);
  if (!end) return { startDate: todayInOffice(), endDate: '' };
  const startDate = addDays(end, 1);
  const [sy, sm] = start.split('-').map(Number);
  const [ny, nm] = startDate.split('-').map(Number);
  const months = (ny - sy) * 12 + (nm - sm);
  const wholeMonths = months > 0 && addMonths(start, months) === startDate;
  const days = Math.max(0, (Date.parse(end) - Date.parse(start)) / 86400000);
  return { startDate, endDate: wholeMonths ? addDays(addMonths(startDate, months), -1) : addDays(startDate, days) };
};

export const RenewContractModal: React.FC<Props> = ({ contract, isOpen, onClose }) => {
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [form, setForm] = useState({ startDate: '', endDate: '', totalAmount: 0 });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setForm({ ...suggestDates(contract), totalAmount: contract.totalAmount });
  }, [isOpen, contract]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await api.post(`/contracts/${contract.id}/renew`, { ...form, endDate: form.endDate || null });
      success(`تم إنشاء المسودة ${res.data.data.contractNumber}`);
      onClose();
      navigate(`/contracts/${res.data.data.id}`);
    } catch (err: any) {
      const data = err.response?.data;
      error(data?.errors?.[0]?.message || data?.message || 'تعذر تجديد العقد');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`تجديد العقد ${contract.contractNumber}`} maxWidth="md">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-slate-600">
          يُنشأ عقد جديد كمسودة بالأطراف والبنود نفسها، ويبقى العقد الحالي محفوظاً كما هو.
        </p>
        <Input label="بداية العقد الجديد" type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        <Input label="نهاية العقد الجديد" type="date" min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        <Input label="قيمة العقد الجديد" type="number" required min={0} step="0.01" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: Number(e.target.value) })} />
        <Button type="submit" isLoading={isSaving} className="w-full">إنشاء العقد المجدد</Button>
      </form>
    </Modal>
  );
};
