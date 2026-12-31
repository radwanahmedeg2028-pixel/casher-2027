import { useRef, useState } from 'react';
import {
  ShieldAlert,
  CalendarX2,
  FileWarning,
  RefreshCw,
  Sun,
  Moon,
  UtensilsCrossed,
  Upload,
  CheckCircle2,
  AlertCircle,
  KeyRound,
} from 'lucide-react';
import { parseLicenseText, type LicenseStatus } from '../../utils/licenseParser';
import type { RestaurantInfo, ThemeMode } from '../../types/pos';
import { BACKDROP_DARK_URL, BACKDROP_LIGHT_URL } from '../../data/seedData';
import { formatDateOnly } from '../../utils/format';

interface LicenseExpiredScreenProps {
  license: LicenseStatus;
  restaurant: RestaurantInfo;
  theme: ThemeMode;
  dbMode: 'supabase' | 'local';
  onToggleTheme: () => void;
  onRecheck: () => Promise<void> | void;
  onReactivate: (params: {
    identifier: string;
    pin: string;
    fileName: string;
    content: string;
  }) => Promise<{ error?: string }>;
}

const MAX_FILE_BYTES = 64 * 1024;

export function LicenseExpiredScreen({
  license,
  restaurant,
  theme,
  dbMode,
  onToggleTheme,
  onRecheck,
  onReactivate,
}: LicenseExpiredScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pendingFile, setPendingFile] = useState<{
    fileName: string;
    content: string;
    parsed: LicenseStatus;
  } | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  const handleRecheck = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await onRecheck();
    } finally {
      setChecking(false);
    }
  };

  const handleFile = (file: File) => {
    setUploadError(null);
    setPendingFile(null);
    if (!file.name.toLowerCase().endsWith('.txt') && file.type && !file.type.startsWith('text/')) {
      setUploadError('يرجى اختيار ملف نصي بصيغة .txt فقط.');
      return;
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setUploadError('حجم ملف الترخيص غير صالح (يجب أن يكون أقل من 64 كيلوبايت).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const parsed = parseLicenseText(content, new Date(), dbMode === 'supabase' ? 'database' : 'local');
      setPendingFile({ fileName: file.name, content, parsed });
      if (!parsed.valid) setUploadError(parsed.message);
      else if (!parsed.licenseKey || parsed.licenseKey.trim().length < 4) {
        setUploadError('الملف لا يحتوي على مفتاح ترخيص صالح (KEY=...).');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleReactivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFile || activating) return;
    if (!pendingFile.parsed.valid || !pendingFile.parsed.licenseKey) {
      setUploadError('يرجى رفع ملف ترخيص صالح يحتوي على KEY وتاريخ انتهاء سارٍ.');
      return;
    }
    if (dbMode === 'supabase' && (!identifier.trim() || !pin.trim())) {
      setUploadError('أدخل اسم المستخدم والرقم السري لمدير النظام للتحقق قبل الحفظ.');
      return;
    }
    setActivating(true);
    setUploadError(null);
    try {
      const res = await onReactivate({
        identifier: identifier.trim(),
        pin: pin.trim(),
        fileName: pendingFile.fileName,
        content: pendingFile.content,
      });
      if (res.error) setUploadError(res.error);
    } finally {
      setActivating(false);
    }
  };

  const backdropUrl = theme === 'dark' ? BACKDROP_DARK_URL : BACKDROP_LIGHT_URL;
  const Icon = license.expired ? CalendarX2 : license.missing ? FileWarning : ShieldAlert;
  const title = license.expired
    ? 'انتهت فترة صلاحية البرنامج'
    : license.missing
    ? 'ملف الصلاحية غير موجود'
    : license.invalidFormat
    ? 'تنسيق ملف الصلاحية غير صحيح'
    : 'البرنامج غير نشط حالياً';

  return (
    <div
      dir="rtl"
      className="relative min-h-screen w-full flex flex-col justify-between bg-[#F6F5F2] dark:bg-[#0F1115] text-[#18181B] dark:text-[#F4F4F5] overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-20 dark:opacity-30"
        style={{ backgroundImage: `url(${backdropUrl})` }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-gradient-to-br from-[#F6F5F2]/88 via-[#F6F5F2]/80 to-[#E9E4DA]/92 dark:from-[#0B0D11]/85 dark:via-[#0F1115]/88 dark:to-[#17120D]/92"
      />

      {/* Top minimal bar */}
      <div className="relative z-10 flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2.5 text-sm font-bold text-zinc-800 dark:text-zinc-200">
          <span className="w-8 h-8 rounded-lg bg-amber-700 dark:bg-amber-600 text-white flex items-center justify-center shrink-0">
            <UtensilsCrossed className="w-4 h-4" />
          </span>
          <span className="whitespace-nowrap">كاشير الرضوان للمطاعم</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white/85 dark:bg-[#171A21]/85 backdrop-blur-sm text-xs font-bold text-zinc-700 dark:text-amber-400 hover:border-amber-600 dark:hover:border-amber-500 transition-colors cursor-pointer"
          aria-label={theme === 'dark' ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
        </button>
      </div>

      {/* Centered lock & reactivation card */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl rounded-2xl bg-white/95 dark:bg-[#151820]/95 backdrop-blur-md border border-zinc-200 dark:border-[#282D38] shadow-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-red-600/12 dark:bg-red-500/15 text-red-700 dark:text-red-400 flex items-center justify-center shrink-0">
              <Icon className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold text-zinc-900 dark:text-white">
                {title}
              </h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {license.message}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-zinc-50 dark:bg-[#101319] border border-zinc-200 dark:border-[#242934] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">تاريخ الانتهاء</div>
              <div className="font-mono font-bold text-red-700 dark:text-red-400 mt-0.5">
                {license.expiresAt || 'غير محدد'}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">تاريخ اليوم</div>
              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {formatDateOnly(new Date().toISOString())}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">الجهة</div>
              <div className="font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
                {license.customerNote || restaurant.name}
              </div>
            </div>
          </div>

          {/* Drag & Drop reactivation form */}
          <form onSubmit={handleReactivateSubmit} className="space-y-3.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                dragging
                  ? 'border-amber-600 bg-amber-600/10'
                  : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#101319] hover:border-amber-600/70'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,text/plain"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = '';
                }}
                className="hidden"
              />
              {pendingFile ? (
                <div className="inline-flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {pendingFile.parsed.valid && pendingFile.parsed.licenseKey ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  )}
                  <span className="font-mono">{pendingFile.fileName}</span>
                  {pendingFile.parsed.expiresAt && (
                    <span className="text-zinc-500 font-mono">
                      · ينتهي {pendingFile.parsed.expiresAt}
                    </span>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <Upload className="w-6 h-6 mx-auto text-amber-700 dark:text-amber-400" />
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    اسحب ملف الترخيص الجديد (.txt) هنا أو اضغط لاختياره
                  </div>
                </div>
              )}
            </div>

            {dbMode === 'supabase' && pendingFile?.parsed.valid && pendingFile.parsed.licenseKey && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="اسم مستخدم مدير النظام"
                  className="h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#101319] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40"
                />
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="الرقم السري (PIN) للمدير"
                  className="h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#101319] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40"
                />
              </div>
            )}

            {uploadError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={
                  !pendingFile?.parsed.valid || !pendingFile.parsed.licenseKey || activating
                }
                className="flex-1 min-w-[180px] h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{activating ? 'جاري التفعيل...' : 'حفظ المفتاح وتفعيل البرنامج'}</span>
              </button>

              <button
                type="button"
                onClick={handleRecheck}
                disabled={checking}
                className="h-11 px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1B1F27] text-zinc-800 dark:text-zinc-100 text-xs font-bold hover:border-amber-600 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                <span>إعادة التحقق</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="relative z-10 text-center pb-4 text-[11px] text-zinc-500 dark:text-zinc-400">
        {restaurant.name} · {restaurant.address}
      </div>
    </div>
  );
}
