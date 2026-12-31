import { useEffect, useState } from 'react';
import {
  UtensilsCrossed,
  Sun,
  Moon,
  LogIn,
  Eye,
  EyeOff,
  Delete,
  AlertCircle,
  UserRound,
} from 'lucide-react';
import {
  ROLE_LABELS,
  type Cashier,
  type RestaurantInfo,
  type ThemeMode,
} from '../../types/pos';
import type { LicenseStatus } from '../../utils/licenseParser';
import { BACKDROP_DARK_URL, BACKDROP_LIGHT_URL } from '../../data/seedData';
import { formatDateOnly, formatTimeOnly } from '../../utils/format';

interface LoginScreenProps {
  restaurant: RestaurantInfo;
  cashiers: Cashier[];
  theme: ThemeMode;
  dbMode: 'supabase' | 'local';
  license?: LicenseStatus | null;
  connectionError?: string | null;
  onToggleTheme: () => void;
  onAuthenticate: (
    identifier: string,
    pin: string
  ) =>
    | { cashier?: Cashier; error?: string }
    | Promise<{ cashier?: Cashier; error?: string }>;
  onLoginSuccess: (cashier: Cashier) => void;
}

export function LoginScreen({
  restaurant,
  cashiers,
  theme,
  dbMode,
  license,
  connectionError,
  onToggleTheme,
  onAuthenticate,
  onLoginSuccess,
}: LoginScreenProps) {
  const isSupabase = dbMode === 'supabase';
  const activeCashiers = isSupabase ? [] : cashiers.filter((c) => c.active);
  const [identifier, setIdentifier] = useState(isSupabase ? '' : activeCashiers[0]?.username || '');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [nowIso, setNowIso] = useState(() => new Date().toISOString());

  useEffect(() => {
    const id = setInterval(() => setNowIso(new Date().toISOString()), 1000);
    return () => clearInterval(id);
  }, []);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await onAuthenticate(identifier, pin);
      if (res.error || !res.cashier) {
        setError(res.error || 'تعذر تسجيل الدخول.');
        return;
      }
      onLoginSuccess(res.cashier);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectCashier = (c: Cashier) => {
    setIdentifier(c.username);
    setPin('');
    setError('');
  };

  const handlePadDigit = (digit: string) => {
    setError('');
    setPin((prev) => (prev.length >= 8 ? prev : prev + digit));
  };

  const handlePadBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handlePadClear = () => {
    setError('');
    setPin('');
  };

  const backdropUrl = theme === 'dark' ? BACKDROP_DARK_URL : BACKDROP_LIGHT_URL;

  return (
    <div
      dir="rtl"
      className="relative min-h-screen w-full flex flex-col justify-between bg-[#F6F5F2] dark:bg-[#0F1115] text-[#18181B] dark:text-[#F4F4F5] overflow-hidden"
    >
      {/* Atmospheric restaurant backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-25 dark:opacity-35 transition-opacity duration-300"
        style={{ backgroundImage: `url(${backdropUrl})` }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-gradient-to-br from-[#F6F5F2]/85 via-[#F6F5F2]/75 to-[#E9E4DA]/90 dark:from-[#0B0D11]/80 dark:via-[#0F1115]/82 dark:to-[#17120D]/90"
      />

      {/* Top minimal utility row */}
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

      {/* Centered split login container */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-white/95 dark:bg-[#151820]/95 backdrop-blur-md border border-zinc-200 dark:border-[#282D38] shadow-2xl items-stretch">
          {/* Start Panel: Brand & Quick Account Selection */}
          <div className="lg:col-span-5 p-6 sm:p-8 bg-zinc-50/90 dark:bg-[#101319]/90 border-b lg:border-b-0 lg:border-l border-zinc-200 dark:border-[#242934] flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                نظام نقاط البيع وإدارة المطاعم
              </div>
              <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white leading-snug">
                تسجيل الدخول للنظام
              </h1>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {restaurant.name} · {restaurant.branchName}
              </p>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 pt-1">
                {formatDateOnly(nowIso)} · {formatTimeOnly(nowIso)}
              </div>
            </div>

            {connectionError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{connectionError}</span>
              </div>
            )}

            {license?.valid && license.daysRemaining <= 15 && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{license.message}</span>
              </div>
            )}

            {!isSupabase ? (
              <>
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    اختر حساب الكاشير النشط
                  </div>
                  <div className="space-y-2 max-h-[260px] overflow-y-auto pl-0.5">
                    {activeCashiers.map((c) => {
                      const selected =
                        identifier.trim().toLowerCase() === c.username.toLowerCase() ||
                        identifier.trim().toLowerCase() === c.code.toLowerCase();
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectCashier(c)}
                          className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-right transition-all cursor-pointer ${
                            selected
                              ? 'border-amber-600 dark:border-amber-500 bg-amber-600/10 dark:bg-amber-500/12 text-zinc-950 dark:text-white'
                              : 'border-zinc-200 dark:border-[#242934] bg-white dark:bg-[#161922] text-zinc-800 dark:text-zinc-200 hover:border-amber-600/50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-amber-700 dark:bg-amber-600 text-white'
                                  : 'bg-zinc-100 dark:bg-[#202530] text-zinc-600 dark:text-zinc-300'
                              }`}
                            >
                              <UserRound className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">{c.name}</div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {ROLE_LABELS[c.role]} · <span className="font-mono">{c.code}</span>
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                            {c.username}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed pt-2 border-t border-zinc-200 dark:border-[#242934]">
                  بيانات تجريبية سريعة — مدير:{' '}
                  <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                    1234
                  </span>{' '}
                  · مشرف:{' '}
                  <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                    2222
                  </span>{' '}
                  · كاشير:{' '}
                  <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                    3333
                  </span>
                </div>
              </>
            ) : (
              <div className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed pt-2 border-t border-zinc-200 dark:border-[#242934]">
                أدخل اسم المستخدم أو كود الكاشير والرقم السري للتحقق الآمن عبر قاعدة بيانات Supabase.
              </div>
            )}
          </div>

          {/* End Panel: Login Form & Tactile PIN Pad */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  اسم المستخدم أو كود الكاشير
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setError('');
                  }}
                  placeholder="مثال: ahmed.r أو C01"
                  autoComplete="username"
                  className="w-full h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-[#101319] border border-zinc-300 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>

              <div>
                <label
                  htmlFor="login-pin"
                  className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  الرقم السري (PIN)
                </label>
                <div className="relative">
                  <input
                    id="login-pin"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      setError('');
                    }}
                    placeholder="أدخل الرقم السري"
                    autoFocus
                    className="w-full h-12 pr-4 pl-11 rounded-xl bg-zinc-50 dark:bg-[#101319] border border-zinc-300 dark:border-zinc-700 text-lg font-mono tracking-[0.28em] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((s) => !s)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                    aria-label={showPin ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Tactile Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2 pt-1" dir="ltr">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handlePadDigit(d)}
                    className="h-12 rounded-xl border border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#1B1F29] hover:bg-zinc-100 dark:hover:bg-[#242936] text-lg font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 transition-colors cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handlePadClear}
                  className="h-12 rounded-xl border border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#1B1F29] hover:bg-zinc-100 dark:hover:bg-[#242936] text-xs font-bold text-red-600 dark:text-red-400 transition-colors cursor-pointer"
                >
                  مسح
                </button>
                <button
                  type="button"
                  onClick={() => handlePadDigit('0')}
                  className="h-12 rounded-xl border border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#1B1F29] hover:bg-zinc-100 dark:hover:bg-[#242936] text-lg font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 transition-colors cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handlePadBackspace}
                  aria-label="حذف رقم"
                  className="h-12 rounded-xl border border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#1B1F29] hover:bg-zinc-100 dark:hover:bg-[#242936] flex items-center justify-center text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                >
                  <Delete className="w-5 h-5" />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-bold shadow-sm disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{submitting ? 'جاري التحقق...' : 'دخول إلى شاشة الكاشير'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Quiet Footer */}
      <div className="relative z-10 text-center pb-4 text-[11px] text-zinc-500 dark:text-zinc-400 space-y-0.5">
        <div>
          {restaurant.name} · {restaurant.address} · هاتف: {restaurant.phone}
        </div>
        {license?.expiresAt && (
          <div className="font-mono tabular-nums">
            صلاحية البرنامج حتى: {license.expiresAt}
          </div>
        )}
      </div>
    </div>
  );
}
