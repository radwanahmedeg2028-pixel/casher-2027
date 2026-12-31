import { useRef, useState } from 'react';
import {
  KeyRound,
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Download,
  CalendarDays,
  Database,
  Clock,
  X,
  Copy,
  Check,
  ShieldCheck,
} from 'lucide-react';
import type { RestaurantInfo } from '../../types/pos';
import {
  buildSampleLicenseContent,
  parseLicenseText,
  type LicenseHistoryEntry,
  type LicenseStatus,
} from '../../utils/licenseParser';
import { formatDateTime } from '../../utils/format';

interface LicenseScreenProps {
  license: LicenseStatus | null;
  history: LicenseHistoryEntry[];
  restaurant: RestaurantInfo;
  dbMode: 'supabase' | 'local';
  tableMissing?: boolean;
  onActivateLicense: (
    fileName: string,
    content: string
  ) => Promise<{ license?: LicenseStatus; history?: LicenseHistoryEntry[]; error?: string }>;
  onRefreshLicense: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const MAX_FILE_BYTES = 64 * 1024; // 64 KB

export function LicenseScreen({
  license,
  history,
  restaurant,
  dbMode,
  tableMissing,
  onActivateLicense,
  onRefreshLicense,
  onNotify,
}: LicenseScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pendingFile, setPendingFile] = useState<{
    fileName: string;
    content: string;
    parsed: LicenseStatus;
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadSelectedFile = (file: File) => {
    setLocalError(null);
    setPendingFile(null);

    if (!file.name.toLowerCase().endsWith('.txt') && file.type && !file.type.startsWith('text/')) {
      setLocalError('يرجى اختيار ملف نصي بصيغة .txt فقط.');
      return;
    }
    if (file.size === 0) {
      setLocalError('الملف المختار فارغ.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setLocalError('حجم ملف الترخيص يتجاوز الحد المسموح (64 كيلوبايت).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const parsed = parseLicenseText(content, new Date(), dbMode === 'supabase' ? 'database' : 'local');
      setPendingFile({ fileName: file.name, content, parsed });
      if (!parsed.valid) {
        setLocalError(parsed.message);
      } else if (!parsed.licenseKey || parsed.licenseKey.trim().length < 4) {
        setLocalError('الملف لا يحتوي على مفتاح ترخيص صالح. أضف سطراً بصيغة KEY=XXXX داخل الملف.');
      }
    };
    reader.onerror = () => {
      setLocalError('تعذر قراءة محتوى الملف من الجهاز.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadSelectedFile(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadSelectedFile(file);
    e.target.value = '';
  };

  const handleSaveToDatabase = async () => {
    if (!pendingFile || saving) return;
    if (!pendingFile.parsed.valid) {
      setLocalError(pendingFile.parsed.message);
      return;
    }
    if (!pendingFile.parsed.licenseKey || pendingFile.parsed.licenseKey.trim().length < 4) {
      setLocalError('يجب أن يحتوي ملف الترخيص على مفتاح صالح (KEY=...) ليتم حفظه في قاعدة البيانات.');
      return;
    }
    setSaving(true);
    setLocalError(null);
    try {
      const res = await onActivateLicense(pendingFile.fileName, pendingFile.content);
      if (res.error) {
        setLocalError(res.error);
        onNotify('error', res.error);
        return;
      }
      setPendingFile(null);
      onNotify(
        'success',
        dbMode === 'supabase'
          ? 'تم استخراج مفتاح الترخيص وحفظه في قاعدة بيانات Supabase بنجاح.'
          : 'تم حفظ وتفعيل مفتاح الترخيص محلياً بنجاح.'
      );
      await onRefreshLicense();
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadSample = () => {
    const content = buildSampleLicenseContent(restaurant.name);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', 'license-sample.txt');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('info', 'تم تحميل ملف الترخيص النموذجي (license-sample.txt).');
  };

  const handleCopyKey = async (id: string, key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onNotify('info', 'تعذر النسخ التلقائي. يمكنك تحديد المفتاح ونسخه يدوياً.');
    }
  };

  const canSubmit =
    Boolean(pendingFile?.parsed.valid) &&
    Boolean(pendingFile?.parsed.licenseKey && pendingFile.parsed.licenseKey.trim().length >= 4);

  const sourceLabel =
    license?.source === 'database'
      ? 'قاعدة البيانات (Supabase)'
      : license?.source === 'local'
      ? 'التخزين المحلي'
      : 'ملف license.txt';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            الترخيص والصلاحية
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
            اسحب ملف الترخيص النصي (.txt) من الكمبيوتر لاستخراج المفتاح وتاريخ الصلاحية وحفظهما في قاعدة البيانات
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadSample}
          className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1B1F27] text-xs font-bold text-zinc-800 dark:text-zinc-100 hover:border-amber-600 dark:hover:border-amber-500 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <span>تحميل نموذج ملف ترخيص (.txt)</span>
        </button>
      </div>

      {tableMissing && dbMode === 'supabase' && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-900 dark:text-amber-200 text-xs leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            جدول <span className="font-mono font-bold">app_licenses</span> غير منشأ بعد في قاعدة بيانات Supabase.
            يعمل النظام حالياً بالملف الاحتياطي <span className="font-mono font-bold">license.txt</span> لحين تنفيذ كود SQL الخاص بالجدول.
          </div>
        </div>
      )}

      {/* Current Active License Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>حالة الترخيص</span>
          </div>
          <div
            className={`text-lg font-extrabold ${
              license?.valid
                ? license.daysRemaining <= 15
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {license?.valid
              ? license.daysRemaining <= 15
                ? 'صالح (قارب الانتهاء)'
                : 'نشط وصالح'
              : 'منتهي أو غير مفعّل'}
          </div>
        </div>

        <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <CalendarDays className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>تاريخ الانتهاء</span>
          </div>
          <div className="text-lg font-mono font-extrabold tabular-nums text-zinc-900 dark:text-white">
            {license?.expiresAt || '—'}
          </div>
        </div>

        <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>الأيام المتبقية</span>
          </div>
          <div className="text-lg font-mono font-extrabold tabular-nums text-zinc-900 dark:text-white">
            {license?.expiresAt ? `${Math.max(0, license.daysRemaining)} يوم` : '—'}
          </div>
        </div>

        <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Database className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>مصدر القراءة الحالي</span>
          </div>
          <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">
            {sourceLabel}
          </div>
        </div>
      </div>

      {/* Active Key Card */}
      {license?.licenseKey && (
        <div className="rounded-xl px-5 py-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-amber-700/12 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                المفتاح النشط حالياً{license.customerNote ? ` · ${license.customerNote}` : ''}
              </div>
              <div
                dir="ltr"
                className="font-mono font-bold text-sm sm:text-base text-zinc-900 dark:text-zinc-100 truncate text-right"
              >
                {license.licenseKey}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleCopyKey('active', license.licenseKey!)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:border-amber-600 cursor-pointer"
          >
            {copiedId === 'active' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ المفتاح</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Main Split: Drag & Drop Upload + Parsed Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl p-6 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] space-y-4">
          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            رفع ملف الترخيص (.txt)
          </h3>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-amber-600 bg-amber-600/10 dark:bg-amber-500/10'
                : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#101319] hover:border-amber-600/70'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={handleFileInput}
              className="hidden"
            />
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-700/12 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-3">
              <Upload className="w-7 h-7" />
            </div>
            <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              اسحب ملف الترخيص وأفلته هنا
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              أو اضغط لاختيار ملف بصيغة <span className="font-mono font-semibold">.txt</span> من الكمبيوتر (بحد أقصى 64 كيلوبايت)
            </p>
          </div>

          {localError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          {/* File Format Help */}
          <div className="rounded-xl bg-zinc-50 dark:bg-[#101319] border border-zinc-200 dark:border-[#242934] p-4 space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="font-bold text-zinc-800 dark:text-zinc-200">
              مثال لمحتوى ملف الترخيص النصي:
            </div>
            <pre
              dir="ltr"
              className="rounded-lg bg-zinc-900 text-amber-300 font-mono text-xs p-3 text-left overflow-x-auto"
            >
              {`CLIENT=${restaurant.name}\nKEY=RDWN-2027-ALRD-9482\nEXPIRES=2027-12-30`}
            </pre>
            <p className="text-[11px]">
              يمكن أيضاً استخدام <span className="font-mono">START=YYYY-MM-DD</span> مع{' '}
              <span className="font-mono">DAYS=365</span> بدلاً من{' '}
              <span className="font-mono">EXPIRES</span>.
            </p>
          </div>
        </div>

        {/* Parsed Preview & Save Action */}
        <div className="lg:col-span-5 rounded-2xl p-6 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                معاينة بيانات الملف المختار
              </h3>
              {pendingFile && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setLocalError(null);
                  }}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  aria-label="إلغاء الملف"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {!pendingFile ? (
              <div className="rounded-xl border border-zinc-200 dark:border-[#242934] bg-zinc-50/70 dark:bg-[#101319] py-14 px-4 text-center space-y-2">
                <FileText className="w-8 h-8 mx-auto text-zinc-400" />
                <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  لم يتم اختيار ملف ترخيص بعد
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-zinc-200 dark:border-[#242934]">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">اسم الملف</span>
                  <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {pendingFile.fileName}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">المفتاح المستخرج</div>
                  <div
                    dir="ltr"
                    className={`rounded-lg px-3 py-2 font-mono text-xs font-bold break-all border text-left ${
                      pendingFile.parsed.licenseKey
                        ? 'bg-emerald-500/8 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                        : 'bg-red-500/8 border-red-500/30 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {pendingFile.parsed.licenseKey || 'غير موجود — أضف KEY=...'}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">الجهة المرخصة</span>
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {pendingFile.parsed.customerNote || '—'}
                  </span>
                </div>

                {pendingFile.parsed.startDate && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">تاريخ البداية</span>
                    <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {pendingFile.parsed.startDate}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">تاريخ الانتهاء</span>
                  <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {pendingFile.parsed.expiresAt || 'غير محدد'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">نتيجة التحقق</span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      canSubmit
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {canSubmit ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>جاهز للحفظ ({pendingFile.parsed.daysRemaining} يوم)</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>غير صالح للحفظ</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canSubmit || saving}
            onClick={handleSaveToDatabase}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Database className="w-4 h-4" />
            <span>
              {saving
                ? 'جاري الحفظ في قاعدة البيانات...'
                : 'حفظ المفتاح وتفعيل الترخيص'}
            </span>
          </button>
        </div>
      </div>

      {/* Activation History Table */}
      <div className="rounded-2xl overflow-hidden bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-[#242934] flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            سجل مفاتيح الترخيص المحفوظة في قاعدة البيانات
          </h3>
          <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
            {history.length} سجل
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-zinc-50 dark:bg-[#11141A] text-xs font-bold text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-[#242934]">
              <tr>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">مفتاح الترخيص</th>
                <th className="px-4 py-3">الجهة</th>
                <th className="px-4 py-3">تاريخ الانتهاء</th>
                <th className="px-4 py-3">الملف</th>
                <th className="px-4 py-3">تم التفعيل بواسطة</th>
                <th className="px-4 py-3">تاريخ الحفظ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-[#242934]">
              {history.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400"
                  >
                    لا توجد مفاتيح ترخيص مسجلة في قاعدة البيانات بعد. اسحب ملف الترخيص بالأعلى لحفظ أول مفتاح.
                  </td>
                </tr>
              ) : (
                history.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-zinc-50/70 dark:hover:bg-[#1B1F29] transition-colors"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-bold ${
                          entry.active
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {entry.active ? 'نشط' : 'سابق'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span dir="ltr">{entry.licenseKey}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyKey(entry.id, entry.licenseKey)}
                          className="p-1 text-zinc-400 hover:text-amber-600 cursor-pointer"
                          title="نسخ المفتاح"
                        >
                          {copiedId === entry.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-700 dark:text-zinc-300">
                      {entry.customerName || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      {entry.expiresAt}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {entry.fileName || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-700 dark:text-zinc-300">
                      {entry.activatedBy || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {formatDateTime(entry.activatedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
