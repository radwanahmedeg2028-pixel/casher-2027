import { useState } from 'react';
import {
  UserPlus,
  Pencil,
  Plus,
  UserCheck,
  UserX,
  LogIn,
  KeyRound,
  X,
} from 'lucide-react';
import { ROLE_LABELS, type Cashier, type CashierRole } from '../../types/pos';

interface CashiersScreenProps {
  cashiers: Cashier[];
  activeCashierId: string;
  nextCode: string;
  isSupabaseMode?: boolean;
  onSaveCashier: (payload: {
    code?: string;
    name: string;
    username: string;
    pin: string;
    role: CashierRole;
    assignedShift: string;
    active: boolean;
  }) => { cashier?: Cashier; error?: string } | Promise<{ cashier?: Cashier; error?: string }>;
  onUpdateCashier: (
    id: string,
    payload: Partial<Omit<Cashier, 'id' | 'createdAt'>>
  ) => { error?: string } | Promise<{ error?: string }>;
  onSwitchActiveCashier: (cashierId: string, pin?: string) => void | { error?: string } | Promise<{ error?: string }>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function CashiersScreen({
  cashiers,
  activeCashierId,
  nextCode,
  isSupabaseMode = false,
  onSaveCashier,
  onUpdateCashier,
  onSwitchActiveCashier,
  onNotify,
}: CashiersScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<CashierRole>('cashier');
  const [assignedShift, setAssignedShift] = useState('صباحية');
  const [active, setActive] = useState(true);

  const [pinModalTarget, setPinModalTarget] = useState<Cashier | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const handleNew = () => {
    setSelectedId(null);
    setCode('');
    setName('');
    setUsername('');
    setPin('');
    setRole('cashier');
    setAssignedShift('صباحية');
    setActive(true);
  };

  const handleSelectRow = (c: Cashier) => {
    setSelectedId(c.id);
    setCode(c.code);
    setName(c.name);
    setUsername(c.username);
    setPin(c.pin);
    setRole(c.role);
    setAssignedShift(c.assignedShift);
    setActive(c.active);
  };

  const handleSave = async () => {
    const res = await onSaveCashier({
      name,
      username,
      pin,
      role,
      assignedShift,
      active,
    });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', `تم إضافة الكاشير "${name}" بالكود التلقائي ${res.cashier?.code || nextCode}.`);
    handleNew();
  };

  const handleUpdate = async () => {
    if (!selectedId) {
      onNotify('info', 'اختر حساب كاشير من الجدول لتعديله.');
      return;
    }
    if (!name.trim() || !username.trim()) {
      onNotify('error', 'الاسم الكامل واسم المستخدم مطلوبان.');
      return;
    }
    const payload: Partial<Omit<Cashier, 'id' | 'createdAt'>> = {
      code,
      name: name.trim(),
      username: username.trim(),
      role,
      assignedShift,
      active,
    };
    if (pin.trim()) payload.pin = pin.trim();
    const res = await onUpdateCashier(selectedId, payload);
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    if (isSupabaseMode) setPin('');
    onNotify('success', `تم تحديث بيانات الكاشير "${name.trim()}".`);
  };

  const handleToggleStatus = async (c: Cashier) => {
    if (c.id === activeCashierId && c.active) {
      onNotify('error', 'لا يمكن إيقاف حساب الكاشير النشط حالياً.');
      return;
    }
    const res = await onUpdateCashier(c.id, { active: !c.active });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('info', !c.active ? `تم تفعيل حساب ${c.name}.` : `تم إيقاف حساب ${c.name}.`);
  };

  const handleConfirmSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalTarget) return;
    if (isSupabaseMode) {
      const res = await onSwitchActiveCashier(pinModalTarget.id, pinInput.trim());
      if (res && 'error' in res && res.error) {
        setPinError(res.error);
        return;
      }
    } else {
      if (pinInput.trim() !== pinModalTarget.pin) {
        setPinError('رمز الدخول (PIN) غير صحيح.');
        return;
      }
      onSwitchActiveCashier(pinModalTarget.id);
    }
    onNotify('success', `تم التبديل إلى الكاشير: ${pinModalTarget.name}.`);
    setPinModalTarget(null);
    setPinInput('');
    setPinError('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
          تسجيل وإدارة الكاشيرين
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
          {cashiers.length} حساب مسجل · {cashiers.filter((c) => c.active).length} نشط · يمكنك التبديل بين الحسابات لاختبار الصلاحيات فوراً
        </p>
      </div>

      {/* Cashier Form */}
      <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              كود الكاشير <span className="text-[11px] font-normal text-amber-700 dark:text-amber-400">(تلقائي)</span>
            </label>
            <input
              type="text"
              readOnly
              value={selectedId ? code : nextCode}
              className="w-full h-10 px-3 rounded-lg bg-zinc-100 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono font-bold tabular-nums text-zinc-600 dark:text-zinc-300 cursor-not-allowed"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              الاسم الكامل
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم الكاشير"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              اسم المستخدم
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="user.name"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              الرقم السري (PIN)
            </label>
            <input
              type="text"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder={isSupabaseMode && selectedId ? 'اتركه فارغاً للإبقاء على الحالي' : '1234'}
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              الدور الوظيفي
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as CashierRole)}
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
            >
              <option value="admin">{ROLE_LABELS.admin}</option>
              <option value="supervisor">{ROLE_LABELS.supervisor}</option>
              <option value="cashier">{ROLE_LABELS.cashier}</option>
            </select>
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              الوردية
            </label>
            <select
              value={assignedShift}
              onChange={(e) => setAssignedShift(e.target.value)}
              className="w-full h-10 px-2 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100"
            >
              <option value="صباحية">صباحية</option>
              <option value="مسائية">مسائية</option>
              <option value="الكل">الكل</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-zinc-200 dark:border-[#282D38]">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-amber-700"
            />
            <span>حساب نشط ومسموح له بالدخول</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>جديد</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={Boolean(selectedId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white disabled:opacity-45 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة كاشير</span>
            </button>
            <button
              type="button"
              onClick={handleUpdate}
              disabled={!selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 disabled:opacity-40 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>تحديث</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cashiers Table */}
      <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right border-collapse">
            <thead className="bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-300">
              <tr>
                <th className="py-3 px-4">الكود</th>
                <th className="py-3 px-3">الاسم</th>
                <th className="py-3 px-3">اسم المستخدم</th>
                <th className="py-3 px-3">الدور</th>
                <th className="py-3 px-3">الوردية</th>
                <th className="py-3 px-3 text-center">الحالة</th>
                <th className="py-3 px-4 text-left">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
              {cashiers.map((c) => {
                const isSelected = selectedId === c.id;
                const isCurrent = activeCashierId === c.id;
                return (
                  <tr
                    key={c.id}
                    onClick={() => handleSelectRow(c)}
                    className={`h-12 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-amber-600/12 dark:bg-amber-500/15'
                        : 'hover:bg-zinc-50 dark:hover:bg-[#1E222B]'
                    }`}
                  >
                    <td className="px-4 font-mono font-bold tabular-nums">{c.code}</td>
                    <td className="px-3 font-bold text-zinc-900 dark:text-zinc-100">
                      {c.name}
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mr-2">
                          (الجلسة الحالية)
                        </span>
                      )}
                    </td>
                    <td className="px-3 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                      {c.username}
                    </td>
                    <td className="px-3 text-xs font-semibold">{ROLE_LABELS[c.role]}</td>
                    <td className="px-3 text-xs text-zinc-600 dark:text-zinc-400">
                      {c.assignedShift}
                    </td>
                    <td className="px-3 text-center text-xs font-bold">
                      <span
                        className={
                          c.active
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {c.active ? 'نشط' : 'موقوف'}
                      </span>
                    </td>
                    <td className="px-4 text-left" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          {c.active ? (
                            <>
                              <UserX className="w-3.5 h-3.5 text-red-600" />
                              <span>إيقاف</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>تفعيل</span>
                            </>
                          )}
                        </button>
                        {c.active && !isCurrent && (
                          <button
                            type="button"
                            onClick={() => {
                              setPinModalTarget(c);
                              setPinInput('');
                              setPinError('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>دخول</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* PIN switch modal */}
      {pinModalTarget && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setPinModalTarget(null)}
        >
          <form
            onSubmit={handleConfirmSwitch}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#171A21] border border-zinc-200 dark:border-[#282D38] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-[#282D38]">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  التبديل إلى حساب {pinModalTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPinModalTarget(null)}
                className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                أدخل رمز الدخول (PIN) الخاص بالحساب ({ROLE_LABELS[pinModalTarget.role]})
                {!isSupabaseMode && (
                  <>
                    . الرمز التجريبي:{' '}
                    <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200">
                      {pinModalTarget.pin}
                    </span>
                  </>
                )}
              </p>
              <input
                type="password"
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError('');
                }}
                placeholder="****"
                className="w-full h-11 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-center text-lg font-mono tracking-widest text-zinc-900 dark:text-zinc-100"
              />
              {pinError && (
                <div className="text-xs font-semibold text-red-600 dark:text-red-400">{pinError}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 bg-zinc-50 dark:bg-[#12151B] border-t border-zinc-200 dark:border-[#282D38]">
              <button
                type="button"
                onClick={() => setPinModalTarget(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-bold rounded-lg bg-amber-700 hover:bg-amber-800 text-white cursor-pointer"
              >
                تأكيد الدخول
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
