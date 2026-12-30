import { useState } from 'react';
import { ShieldCheck, RotateCcw, Users, UserCog } from 'lucide-react';
import {
  PERMISSION_GROUPS,
  ROLE_LABELS,
  type Cashier,
  type CashierRole,
  type PermissionKey,
  type PermissionMatrix,
} from '../../types/pos';

interface PermissionsScreenProps {
  rolePermissions: Record<CashierRole, PermissionMatrix>;
  cashiers: Cashier[];
  onUpdateRolePermission: (role: CashierRole, key: PermissionKey, value: boolean) => void;
  onUpdateCashierOverride: (
    cashierId: string,
    key: PermissionKey,
    value: boolean | undefined
  ) => void;
  onResetCashierOverrides: (cashierId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function PermissionsScreen({
  rolePermissions,
  cashiers,
  onUpdateRolePermission,
  onUpdateCashierOverride,
  onResetCashierOverrides,
  onNotify,
}: PermissionsScreenProps) {
  const [mode, setMode] = useState<'roles' | 'cashier'>('roles');
  const [selectedCashierId, setSelectedCashierId] = useState<string>(
    cashiers.find((c) => c.role !== 'admin')?.id || cashiers[0]?.id || ''
  );

  const selectedCashier = cashiers.find((c) => c.id === selectedCashierId);
  const roles: CashierRole[] = ['admin', 'supervisor', 'cashier'];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            تحديد الصلاحيات والتحكم بالوصول
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
            تُطبَّق التعديلات فوراً على القائمة الجانبية وأزرار الخصم والمرتجع والنسخ الاحتياطي والتقارير
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
          <button
            type="button"
            onClick={() => setMode('roles')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              mode === 'roles'
                ? 'bg-amber-700 text-white dark:bg-amber-600'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>حسب الدور الوظيفي</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('cashier')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              mode === 'cashier'
                ? 'bg-amber-700 text-white dark:bg-amber-600'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <UserCog className="w-3.5 h-3.5" />
            <span>تخصيص لكل كاشير</span>
          </button>
        </div>
      </div>

      {mode === 'cashier' && (
        <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
              اختر حساب الكاشير:
            </label>
            <select
              value={selectedCashierId}
              onChange={(e) => setSelectedCashierId(e.target.value)}
              className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
            >
              {cashiers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — ({ROLE_LABELS[c.role]})
                </option>
              ))}
            </select>
          </div>
          {selectedCashier && (
            <button
              type="button"
              onClick={() => {
                onResetCashierOverrides(selectedCashier.id);
                onNotify('info', `تمت إعادة صلاحيات ${selectedCashier.name} لقيم الدور الافتراضية.`);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:text-amber-700 dark:hover:text-amber-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة صلاحيات الدور الافتراضية</span>
            </button>
          )}
        </div>
      )}

      {/* Permission Matrix */}
      <div className="space-y-4">
        {PERMISSION_GROUPS.map((group) => (
          <div
            key={group.id}
            className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden"
          >
            <div className="px-4 py-3 bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{group.label}</h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right border-collapse">
                <thead className="border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-4">الصلاحية</th>
                    {mode === 'roles' ? (
                      roles.map((r) => (
                        <th key={r} className="py-2.5 px-4 text-center w-36">
                          {ROLE_LABELS[r]}
                        </th>
                      ))
                    ) : (
                      <>
                        <th className="py-2.5 px-4 text-center w-32">حسب الدور</th>
                        <th className="py-2.5 px-4 text-center w-44">القيمة المخصصة</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
                  {group.items.map((perm) => {
                    const roleDefault = selectedCashier
                      ? rolePermissions[selectedCashier.role][perm.key]
                      : false;
                    const overrideVal = selectedCashier?.customPermissions?.[perm.key];

                    return (
                      <tr key={perm.key} className="h-12 hover:bg-zinc-50 dark:hover:bg-[#1E222B]">
                        <td className="px-4 py-2">
                          <div className="font-bold text-zinc-900 dark:text-zinc-100 text-xs sm:text-sm">
                            {perm.label}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {perm.description}
                          </div>
                        </td>

                        {mode === 'roles' ? (
                          roles.map((r) => {
                            const checked = rolePermissions[r][perm.key];
                            const lockedAdmin = r === 'admin' && perm.key === 'tab_permissions';
                            return (
                              <td key={r} className="px-4 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={lockedAdmin}
                                  onChange={(e) => {
                                    onUpdateRolePermission(r, perm.key, e.target.checked);
                                  }}
                                  className="w-4 h-4 accent-amber-700 cursor-pointer disabled:opacity-40"
                                  aria-label={`${perm.label} - ${ROLE_LABELS[r]}`}
                                />
                              </td>
                            );
                          })
                        ) : (
                          <>
                            <td className="px-4 text-center text-xs font-semibold">
                              <span
                                className={
                                  roleDefault
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-zinc-400'
                                }
                              >
                                {roleDefault ? 'مسموح' : 'محظور'}
                              </span>
                            </td>
                            <td className="px-4 text-center">
                              {selectedCashier && (
                                <select
                                  value={
                                    overrideVal === undefined
                                      ? 'inherit'
                                      : overrideVal
                                      ? 'allow'
                                      : 'deny'
                                  }
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    onUpdateCashierOverride(
                                      selectedCashier.id,
                                      perm.key,
                                      v === 'inherit' ? undefined : v === 'allow'
                                    );
                                  }}
                                  className="h-8 px-2.5 rounded-md bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                                >
                                  <option value="inherit">تلقائي حسب الدور</option>
                                  <option value="allow">سماح مخصص</option>
                                  <option value="deny">منع مخصص</option>
                                </select>
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
