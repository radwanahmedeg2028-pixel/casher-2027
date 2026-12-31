import { useState } from 'react';
import {
  ShieldAlert,
  CalendarX2,
  FileWarning,
  RefreshCw,
  Sun,
  Moon,
  UtensilsCrossed,
} from 'lucide-react';
import type { LicenseStatus } from '../../utils/licenseParser';
import type { RestaurantInfo, ThemeMode } from '../../types/pos';
import { BACKDROP_DARK_URL, BACKDROP_LIGHT_URL } from '../../data/seedData';
import { formatDateOnly } from '../../utils/format';

interface LicenseExpiredScreenProps {
  license: LicenseStatus;
  restaurant: RestaurantInfo;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRecheck: () => Promise<void> | void;
}

export function LicenseExpiredScreen({
  license,
  restaurant,
  theme,
  onToggleTheme,
  onRecheck,
}: LicenseExpiredScreenProps) {
  const [checking, setChecking] = useState(false);

  const handleRecheck = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await onRecheck();
    } finally {
      setChecking(false);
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

      {/* Centered lock card */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-xl rounded-2xl bg-white/95 dark:bg-[#151820]/95 backdrop-blur-md border border-zinc-200 dark:border-[#282D38] shadow-2xl p-6 sm:p-8 space-y-6">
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

          <div className="rounded-xl bg-zinc-50 dark:bg-[#101319] border border-zinc-200 dark:border-[#242934] p-4 space-y-2.5 text-sm">
            {license.customerNote && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">الجهة المرخصة</span>
                <span className="font-bold text-zinc-900 dark:text-zinc-100">
                  {license.customerNote}
                </span>
              </div>
            )}
            {license.startDate && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">تاريخ بدء الصلاحية</span>
                <span className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  {license.startDate}
                </span>
              </div>
            )}
            {license.expiresAt && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">تاريخ انتهاء الصلاحية</span>
                <span className="font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                  {license.expiresAt}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-[#242934]">
              <span className="text-zinc-500 dark:text-zinc-400">تاريخ اليوم</span>
              <span className="font-mono tabular-nums font-semibold text-zinc-800 dark:text-zinc-200">
                {formatDateOnly(new Date().toISOString())}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-amber-600/8 dark:bg-amber-500/10 border border-amber-600/25 dark:border-amber-500/25 p-4 text-xs text-zinc-700 dark:text-zinc-300 space-y-2 leading-relaxed">
            <div className="font-bold text-amber-800 dark:text-amber-300">
              طريقة تجديد الصلاحية:
            </div>
            <p>
              افتح الملف{' '}
              <span className="font-mono font-bold text-zinc-900 dark:text-white">
                license.txt
              </span>{' '}
              داخل مجلد البرنامج وحدّث تاريخ الانتهاء بالشكل التالي:
            </p>
            <div
              dir="ltr"
              className="rounded-lg bg-zinc-900 text-amber-300 font-mono text-xs px-3 py-2 text-left"
            >
              EXPIRES=2027-12-30
            </div>
            <p>أو حدد تاريخ البدء وعدد الأيام:</p>
            <div
              dir="ltr"
              className="rounded-lg bg-zinc-900 text-amber-300 font-mono text-xs px-3 py-2 text-left whitespace-pre"
            >
              {'START=2026-12-30\nDAYS=365'}
            </div>
          </div>

          <button
            type="button"
            onClick={handleRecheck}
            disabled={checking}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'جاري التحقق من الملف...' : 'إعادة التحقق من الصلاحية'}</span>
          </button>
        </div>
      </div>

      <div className="relative z-10 text-center pb-4 text-[11px] text-zinc-500 dark:text-zinc-400">
        {restaurant.name} · {restaurant.address}
      </div>
    </div>
  );
}
