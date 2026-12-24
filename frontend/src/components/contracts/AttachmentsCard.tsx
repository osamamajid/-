import React, { useRef, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import api from '../../config/api';
import { Attachment, Contract } from '../../types/contract.types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/formatters';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';

const KINDS: Record<Attachment['kind'], string> = {
  IDENTITY: 'صورة هوية',
  SIGNED_COPY: 'النسخة الموقعة',
  OTHER: 'مرفق آخر',
};
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2200;

// صور الهاتف أكبر من حد الرفع غالباً، فتُصغَّر قبل الإرسال مع بقائها مقروءة
const shrinkImage = async (file: File): Promise<Blob> => {
  if (!file.type.startsWith('image/') || file.size <= 1024 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return blob && blob.size < file.size ? blob : file;
};

interface Props {
  contract: Contract;
  onChange: (attachments: Attachment[]) => void;
}

export const AttachmentsCard: React.FC<Props> = ({ contract, onChange }) => {
  const { hasPermission } = useAuth();
  const { success, error } = useToast();
  const attachments = contract.attachments || [];
  const canEdit = hasPermission('contracts:edit');
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Attachment['kind']>('IDENTITY');
  const [isBusy, setIsBusy] = useState(false);
  const [viewing, setViewing] = useState<{ file: Attachment; url: string } | null>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);

  const upload = async (files: File[]) => {
    setIsBusy(true);
    const added: Attachment[] = [];
    for (const file of files) {
      try {
        const body = await shrinkImage(file);
        if (body.size > MAX_BYTES) throw new Error('حجم الملف أكبر من 4 ميغابايت');
        const res = await api.post(`/contracts/${contract.id}/attachments`, body, {
          headers: {
            'Content-Type': body.type,
            'X-File-Name': encodeURIComponent(file.name),
            'X-File-Kind': kind,
          },
        });
        added.push(res.data.data);
      } catch (err: any) {
        error(`${file.name}: ${err.response?.data?.message || (err.isAxiosError ? 'تعذر الرفع' : err.message)}`);
      }
    }
    if (added.length) {
      onChange([...attachments, ...added]);
      success(added.length === 1 ? 'تم رفع المرفق' : `تم رفع ${added.length} مرفقات`);
    }
    setIsBusy(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const open = async (file: Attachment) => {
    try {
      const res = await api.get(`/contracts/${contract.id}/attachments/${file.id}`, { responseType: 'blob' });
      setViewing({ file, url: URL.createObjectURL(res.data) });
    } catch {
      error('تعذر فتح المرفق');
    }
  };

  const close = () => {
    if (viewing) URL.revokeObjectURL(viewing.url);
    setViewing(null);
  };

  const remove = async () => {
    if (!deleting) return;
    setIsBusy(true);
    try {
      await api.delete(`/contracts/${contract.id}/attachments/${deleting.id}`);
      onChange(attachments.filter((a) => a.id !== deleting.id));
      success('تم حذف المرفق');
      setDeleting(null);
    } catch (err: any) {
      error(err.response?.data?.message || 'تعذر حذف المرفق');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Card
      title="مرفقات العقد"
      subtitle="صور الهويات والنسخة الموقعة: صور أو PDF حتى 4 ميغابايت"
      action={canEdit && (
        <div className="flex items-center gap-2">
          <select aria-label="نوع المرفق" value={kind} onChange={(e) => setKind(e.target.value as Attachment['kind'])}
            className="text-xs rounded-lg border border-slate-200 px-2 py-1.5 bg-white">
            {Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <input ref={inputRef} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => e.target.files?.length && upload(Array.from(e.target.files))} />
          <Button size="sm" variant="outline" isLoading={isBusy && !deleting} onClick={() => inputRef.current?.click()} icon={<Upload className="w-4 h-4" />}>
            رفع
          </Button>
        </div>
      )}
    >
      {attachments.length === 0 && <p className="text-xs text-slate-500">لا توجد مرفقات.</p>}
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {attachments.map((a) => (
          <li key={a.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            {a.mimeType.startsWith('image/') ? <ImageIcon className="w-5 h-5 text-brand-600 shrink-0" /> : <FileText className="w-5 h-5 text-brand-600 shrink-0" />}
            <button type="button" onClick={() => open(a)} className="flex-1 min-w-0 text-right">
              <span className="block text-xs font-bold text-slate-900 truncate">{KINDS[a.kind]}</span>
              <span className="block text-[11px] text-slate-500 truncate">{a.fileName} • {formatDate(a.createdAt)}</span>
            </button>
            {canEdit && (
              <button type="button" title="حذف المرفق" onClick={() => setDeleting(a)} className="p-1.5 text-slate-400 hover:text-danger-600">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </li>
        ))}
      </ul>

      <Modal isOpen={!!viewing} onClose={close} title={viewing?.file.fileName} maxWidth="4xl">
        {viewing && (
          <div className="space-y-3">
            {viewing.file.mimeType.startsWith('image/')
              ? <img src={viewing.url} alt={KINDS[viewing.file.kind]} className="max-h-[70vh] mx-auto rounded-lg" />
              : <iframe src={viewing.url} title={viewing.file.fileName} className="w-full h-[70vh] rounded-lg border" />}
            <a href={viewing.url} download={viewing.file.fileName} className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700">
              <Download className="w-4 h-4" /> تنزيل الملف
            </a>
          </div>
        )}
      </Modal>
      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} isLoading={isBusy}
        title="حذف المرفق نهائياً؟" message={`سيُحذف «${deleting?.fileName}» ولا يمكن استعادته.`} confirmText="حذف" />
    </Card>
  );
};
