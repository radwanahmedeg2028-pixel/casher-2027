import { useRef, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  Upload,
  RotateCcw,
  X,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { PosDatabase } from '../types/pos';
import { formatDateTime } from '../utils/format';

interface BackupModalProps {
  open: boolean;
  db: PosDatabase;
  canBackup: boolean;
  onClose: () => void;
  onExportBackup: () => void;
  onRestoreBackup: (rawJson: string) => { error?: string };
  onResetSeed: () => void;
}

export function BackupModal({
  open,
  db,
  canBackup,
  onClose,
  onExportBackup,
  onRestoreBackup,
  onResetSeed,
}: BackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    rawJson: string;
    counts: { items: number; invoices: number; returns: number; cashiers: number };
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setStatusError(null);
    setPendingRestore(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const parsed = JSON.parse(text);
        const candidate = parsed.data ?? parsed;
        if (
          !candidate ||
          !Array.isArray(candidate.items) ||
          !Array.isArray(candidate.invoices) ||
          !Array.isArray(candidate.cashiers)
        ) {
          setStatusError('الملف المحدد لا يطابق بنية النسخة الاحتياطية للنظام.');
          return;
        }
        setPendingRestore({
          fileName: file.name,
          rawJson: text,
          counts: {
            items: candidate.items.length,
            invoices: candidate.invoices.length,
            returns: Array.isArray(candidate.returns) ? candidate.returns.length : 0,
            cashiers: candidate.cashiers.length,
          },
        });
      } catch {
        setStatusError('تعذر قراءة ملف JSON. تأكد من سلامة الملف.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const confirmRestoreAction = () => {
    if (!pendingRestore) return;
    const res = onRestoreBackup(pendingRestore.rawJson);
    if (res.error) {
      setStatusError(res.error);
      return;
    }
    setPendingRestore(null);
    setStatusError(null);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white dark:bg-[#171A21] border border-zinc-200 dark:border-[#282D38] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-200 dark:border-[#282D38]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-amber-600/10 text-amber-700 dark:text-amber-400">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                النسخ الاحتياطي واستعادة البيانات
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                تصدير أو استيراد لقطة كاملة بصيغة JSON
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Last backup summary */}
          <div className="rounded-lg p-4 bg-zinc-50 dark:bg-[#12151B] border border-zinc-200 dark:border-[#282D38] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <Clock className="w-4 h-4" />
                <span>آخر نسخة احتياطية</span>
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {formatDateTime(db.lastBackupAt)}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-zinc-200 dark:border-[#282D38] text-center">
              <div>
                <div className="text-base font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {db.items.length}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">أصناف</div>
              </div>
              <div>
                <div className="text-base font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {db.invoices.length}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">فواتير بيع</div>
              </div>
              <div>
                <div className="text-base font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {db.returns.length}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">مرتجعات</div>
              </div>
              <div>
                <div className="text-base font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {db.cashiers.length}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">كاشيرين</div>
              </div>
            </div>
          </div>

          {!canBackup ? (
            <div className="flex items-center gap-2.5 p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>ليس لديك صلاحية تنفيذ النسخ الاحتياطي أو الاستعادة. تواصل مع مدير النظام.</span>
            </div>
          ) : (
            <>
              {statusError && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-sm">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{statusError}</span>
                </div>
              )}

              {pendingRestore ? (
                <div className="rounded-lg p-4 border border-amber-500/40 bg-amber-500/5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>تأكيد استعادة الملف: {pendingRestore.fileName}</span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    سيتم استبدال البيانات الحالية بمحتوى النسخة الاحتياطية ({pendingRestore.counts.items} صنف · {pendingRestore.counts.invoices} فاتورة بيع · {pendingRestore.counts.returns} مرتجع · {pendingRestore.counts.cashiers} كاشير).
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={confirmRestoreAction}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white cursor-pointer"
                    >
                      تأكيد الاستعادة الآن
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRestore(null)}
                      className="px-3 py-2 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="flex flex-col items-center justify-center gap-2 p-4 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-5 h-5" />
                    <span className="text-sm font-bold">تصدير نسخة احتياطية</span>
                    <span className="text-[11px] opacity-85">ملف JSON كامل</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 p-4 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1E222B] text-zinc-900 dark:text-zinc-100 hover:border-amber-600 dark:hover:border-amber-500 transition-colors cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                    <span className="text-sm font-bold">استعادة من ملف</span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      اختيار ملف .json
                    </span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-zinc-200 dark:border-[#282D38] flex items-center justify-between gap-3">
                {!confirmReset ? (
                  <>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      يمكنك إعادة تحميل البيانات التجريبية الافتراضية للمطعم عند الحاجة.
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إعادة ضبط</span>
                    </button>
                  </>
                ) : (
                  <div className="w-full flex items-center justify-between gap-2 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30">
                    <span className="text-xs font-semibold text-red-700 dark:text-red-300">
                      هل أنت متأكد من مسح التعديلات والعودة للبيانات الافتراضية؟
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onResetSeed();
                          setConfirmReset(false);
                          onClose();
                        }}
                        className="px-2.5 py-1 text-xs font-bold rounded bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                      >
                        تأكيد
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="px-2.5 py-1 text-xs font-semibold rounded border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                      >
                        لا
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
