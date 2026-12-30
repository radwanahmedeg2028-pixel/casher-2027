/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UtensilsCrossed,
  LayoutGrid,
  PackagePlus,
  ShoppingCart,
  RotateCcw,
  BarChart3,
  Users,
  ShieldCheck,
  Sun,
  Moon,
  DatabaseBackup,
  ChevronDown,
  Menu,
  X,
  Lock,
  LogOut,
} from 'lucide-react';
import {
  ROLE_LABELS,
  type CashierRole,
  type NavTab,
  type PermissionKey,
  type PosDatabase,
  type ReportSubTab,
  type ReturnInvoice,
  type SalesInvoice,
  type ThemeMode,
} from './types/pos';
import { BACKDROP_DARK_URL, BACKDROP_LIGHT_URL } from './data/seedData';
import { posService } from './services/posService';
import { formatDateOnly, formatTimeOnly } from './utils/format';
import { LoginScreen } from './components/screens/LoginScreen';
import { CategoriesScreen } from './components/screens/CategoriesScreen';
import { ItemsScreen } from './components/screens/ItemsScreen';
import { SalesScreen } from './components/screens/SalesScreen';
import { ReturnsScreen } from './components/screens/ReturnsScreen';
import { ReportsScreen } from './components/screens/ReportsScreen';
import { CashiersScreen } from './components/screens/CashiersScreen';
import { PermissionsScreen } from './components/screens/PermissionsScreen';
import { ReceiptModal } from './components/ReceiptModal';
import { BackupModal } from './components/BackupModal';
import { Toast, type ToastMessage } from './components/Toast';

export default function App() {
  const [db, setDb] = useState<PosDatabase>(() => posService.loadDatabase());
  const [theme, setTheme] = useState<ThemeMode>(() => posService.getTheme());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<NavTab>('sales');
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>('sales');
  const [reportsOpen, setReportsOpen] = useState<boolean>(true);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState<boolean>(false);

  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [previewSale, setPreviewSale] = useState<SalesInvoice | null>(null);
  const [previewReturn, setPreviewReturn] = useState<ReturnInvoice | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [nowIso, setNowIso] = useState(() => new Date().toISOString());

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    posService.setTheme(theme);
  }, [theme]);

  // Live clock tick
  useEffect(() => {
    const id = setInterval(() => setNowIso(new Date().toISOString()), 1000);
    return () => clearInterval(id);
  }, []);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3600);
  }, []);

  const activeCashier = useMemo(
    () => db.cashiers.find((c) => c.id === db.activeCashierId) || db.cashiers[0],
    [db.cashiers, db.activeCashierId]
  );

  const permissions = useMemo(
    () => posService.resolvePermissions(db, activeCashier),
    [db, activeCashier]
  );

  const activeShift = useMemo(() => posService.getActiveShift(db), [db]);

  // Ensure active tab is permitted after role switch / permission edits
  useEffect(() => {
    const tabAllowed: Record<NavTab, boolean> = {
      categories: permissions.tab_categories,
      items: permissions.tab_items,
      sales: permissions.tab_sales,
      returns: permissions.tab_returns,
      reports: permissions.tab_reports,
      cashiers: permissions.tab_cashiers,
      permissions: permissions.tab_permissions,
    };
    if (!tabAllowed[activeTab]) {
      const firstAllowed = (
        ['sales', 'categories', 'items', 'returns', 'reports', 'cashiers', 'permissions'] as NavTab[]
      ).find((t) => tabAllowed[t]);
      if (firstAllowed) setActiveTab(firstAllowed);
    }
    if (activeTab === 'reports') {
      const subAllowed: Record<ReportSubTab, boolean> = {
        cash: permissions.report_cash,
        shifts: permissions.report_shifts,
        sales: permissions.report_sales,
      };
      if (!subAllowed[reportSubTab]) {
        const firstSub = (['sales', 'cash', 'shifts'] as ReportSubTab[]).find((s) => subAllowed[s]);
        if (firstSub) setReportSubTab(firstSub);
      }
    }
  }, [permissions, activeTab, reportSubTab]);

  // Nav config matching exact requested Arabic labels
  const navItems: { id: NavTab; label: string; icon: typeof PackagePlus; allowed: boolean }[] = [
    { id: 'categories', label: 'تسجيل التصنيفات', icon: LayoutGrid, allowed: permissions.tab_categories },
    { id: 'items', label: 'تسجيل صنف', icon: PackagePlus, allowed: permissions.tab_items },
    { id: 'sales', label: 'فاتورة بيع', icon: ShoppingCart, allowed: permissions.tab_sales },
    { id: 'returns', label: 'فاتورة مرتجع', icon: RotateCcw, allowed: permissions.tab_returns },
    { id: 'reports', label: 'التقارير', icon: BarChart3, allowed: permissions.tab_reports },
    { id: 'cashiers', label: 'تسجيل كاشير', icon: Users, allowed: permissions.tab_cashiers },
    { id: 'permissions', label: 'تحديد الصلاحيات', icon: ShieldCheck, allowed: permissions.tab_permissions },
  ];

  const reportSubs: { id: ReportSubTab; label: string; allowed: boolean }[] = [
    { id: 'cash', label: 'النقدية', allowed: permissions.report_cash },
    { id: 'shifts', label: 'الوردية', allowed: permissions.report_shifts },
    { id: 'sales', label: 'المبيعات', allowed: permissions.report_sales },
  ];

  const handleExportBackup = () => {
    const { db: updated, snapshot } = posService.createBackupSnapshot(db);
    setDb(updated);
    const json = JSON.stringify(snapshot, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    link.href = url;
    link.setAttribute('download', `alradwan-pos-backup-${stamp}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify('success', 'تم تصدير النسخة الاحتياطية بنجاح.');
  };

  const handleRestoreBackup = (rawJson: string) => {
    const res = posService.validateAndRestoreSnapshot(rawJson);
    if (res.error || !res.db) return { error: res.error || 'تعذر استعادة النسخة الاحتياطية.' };
    setDb(res.db);
    notify('success', 'تمت استعادة البيانات من النسخة الاحتياطية بنجاح.');
    return {};
  };

  const handleResetSeed = () => {
    const fresh = posService.resetToSeed();
    setDb(fresh);
    notify('info', 'تمت إعادة تحميل البيانات التجريبية الافتراضية للمطعم.');
  };

  const backdropUrl = theme === 'dark' ? BACKDROP_DARK_URL : BACKDROP_LIGHT_URL;

  const activeScreenAllowed = navItems.find((n) => n.id === activeTab)?.allowed ?? false;

  if (!isAuthenticated) {
    return (
      <>
        <LoginScreen
          restaurant={db.restaurant}
          cashiers={db.cashiers}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onAuthenticate={(identifier, pin) => posService.authenticateCashier(db, identifier, pin)}
          onLoginSuccess={(cashier) => {
            setDb(posService.setActiveCashier(db, cashier.id));
            setIsAuthenticated(true);
            setActiveTab('sales');
            notify('success', `مرحباً ${cashier.name} — تم تسجيل الدخول بنجاح.`);
          }}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  return (
    <div
      dir="rtl"
      className="relative min-h-screen flex bg-[#F6F5F2] dark:bg-[#0F1115] text-[#18181B] dark:text-[#F4F4F5]"
    >
      {/* Subtle restaurant-themed background layer with measured readability scrim */}
      <div
        aria-hidden="true"
        className="no-print fixed inset-0 z-0 pointer-events-none bg-cover bg-center bg-no-repeat opacity-[0.14] dark:opacity-[0.22] transition-opacity duration-300"
        style={{ backgroundImage: `url(${backdropUrl})` }}
      />
      <div
        aria-hidden="true"
        className="no-print fixed inset-0 z-0 pointer-events-none bg-gradient-to-b from-[#F6F5F2]/85 via-[#F6F5F2]/90 to-[#F6F5F2]/95 dark:from-[#0F1115]/80 dark:via-[#0F1115]/88 dark:to-[#0F1115]/95"
      />

      {/* Mobile backdrop for sidebar */}
      {sidebarMobileOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarMobileOpen(false)}
        />
      )}

      {/* Persistent RTL Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 right-0 z-50 h-screen w-[248px] shrink-0 flex flex-col bg-white/95 dark:bg-[#14171D]/95 backdrop-blur-md border-l border-zinc-200 dark:border-[#242934] transition-transform duration-200 ${
          sidebarMobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-[#242934]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-700 dark:bg-amber-600 text-white flex items-center justify-center shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-zinc-900 dark:text-white truncate">
                كاشير الرضوان للمطاعم
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {db.restaurant.branchName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarMobileOpen(false)}
            className="lg:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            aria-label="إغلاق القائمة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isReports = item.id === 'reports';

            return (
              <div key={item.id}>
                <button
                  type="button"
                  disabled={!item.allowed}
                  onClick={() => {
                    if (!item.allowed) {
                      notify('error', `لا تملك صلاحية الدخول إلى "${item.label}".`);
                      return;
                    }
                    setActiveTab(item.id);
                    if (isReports) setReportsOpen((o) => (activeTab === 'reports' ? !o : true));
                    else setSidebarMobileOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    isActive
                      ? 'bg-amber-700 text-white dark:bg-amber-600'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E222B] hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {!item.allowed ? (
                    <Lock className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  ) : isReports ? (
                    <ChevronDown
                      className={`w-4 h-4 transition-transform shrink-0 ${
                        reportsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  ) : null}
                </button>

                {isReports && reportsOpen && item.allowed && (
                  <div className="mt-1 mr-6 pr-3 border-r border-zinc-200 dark:border-[#2A303D] space-y-0.5">
                    {reportSubs.map((sub) => {
                      const subActive = activeTab === 'reports' && reportSubTab === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          disabled={!sub.allowed}
                          onClick={() => {
                            setActiveTab('reports');
                            setReportSubTab(sub.id);
                            setSidebarMobileOpen(false);
                          }}
                          className={`w-full text-right px-3 py-2 rounded-md text-xs font-bold transition-colors cursor-pointer flex items-center justify-between disabled:opacity-35 disabled:cursor-not-allowed ${
                            subActive
                              ? 'text-amber-700 dark:text-amber-400 bg-amber-600/10'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100/70 dark:hover:bg-[#1E222B]'
                          }`}
                        >
                          <span>{sub.label}</span>
                          {!sub.allowed && <Lock className="w-3 h-3" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Subtle Sidebar Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-[#242934] text-[11px] text-zinc-500 dark:text-zinc-400 space-y-1">
          <div className="font-semibold text-zinc-700 dark:text-zinc-300">
            {db.restaurant.name}
          </div>
          <div className="font-mono tabular-nums">
            {formatDateOnly(nowIso)} · {formatTimeOnly(nowIso)}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="no-print sticky top-0 z-30 h-16 px-4 lg:px-6 flex items-center justify-between gap-4 bg-white/90 dark:bg-[#14171D]/90 backdrop-blur-md border-b border-zinc-200 dark:border-[#242934]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                {activeCashier?.name}
              </span>
              <span className="text-zinc-400 hidden sm:inline">·</span>
              <span className="text-zinc-600 dark:text-zinc-400 hidden sm:inline whitespace-nowrap">
                {activeCashier ? ROLE_LABELS[activeCashier.role] : ''}
              </span>
              <span className="text-zinc-400 hidden md:inline">·</span>
              <span
                className={`hidden md:inline font-semibold whitespace-nowrap ${
                  activeShift
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {activeShift ? `وردية مفتوحة (${activeShift.shiftNumber})` : 'لا توجد وردية مفتوحة'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setBackupModalOpen(true)}
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1B1F27] text-xs font-bold text-zinc-800 dark:text-zinc-100 hover:border-amber-600 dark:hover:border-amber-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              <DatabaseBackup className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <span>النسخ الاحتياطي</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1B1F27] text-zinc-700 dark:text-amber-400 hover:border-amber-600 dark:hover:border-amber-500 transition-colors cursor-pointer"
              aria-label={theme === 'dark' ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsAuthenticated(false);
                notify('info', 'تم تسجيل الخروج بنجاح.');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1B1F27] text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
              title="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {!activeScreenAllowed ? (
            <div className="rounded-xl p-16 text-center bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] space-y-2">
              <Lock className="w-10 h-10 mx-auto text-zinc-400" />
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                لا توجد صلاحية للوصول إلى هذه الشاشة
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                يرجى التواصل مع مدير النظام لمنحك صلاحيات الوصول المطلوبة.
              </p>
            </div>
          ) : (
            <>
              {activeTab === 'categories' && (
                <CategoriesScreen
                  categories={db.categories}
                  items={db.items}
                  restaurant={db.restaurant}
                  nextCode={posService.getNextCategoryCode(db)}
                  canManage={permissions.action_manage_categories}
                  canPrintExport={permissions.action_print_export}
                  onSaveCategory={(payload) => {
                    const res = posService.saveCategory(db, payload);
                    if (!res.error) setDb(res.db);
                    return { category: res.category, error: res.error };
                  }}
                  onUpdateCategory={(id, payload) => {
                    const res = posService.updateCategory(db, id, payload);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onDeleteCategory={(id) => {
                    const res = posService.deleteCategory(db, id);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'items' && (
                <ItemsScreen
                  items={db.items}
                  categories={db.categories}
                  restaurant={db.restaurant}
                  nextCode={posService.getNextItemCode(db)}
                  canManage={permissions.action_manage_items}
                  canPrintExport={permissions.action_print_export}
                  onSaveItem={(payload) => {
                    const res = posService.saveItem(db, payload);
                    if (!res.error) setDb(res.db);
                    return { item: res.item, error: res.error };
                  }}
                  onUpdateItem={(id, payload) => {
                    const res = posService.updateItem(db, id, payload);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onDeleteItem={(id) => {
                    setDb(posService.deleteItem(db, id));
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'sales' && (
                <SalesScreen
                  items={db.items}
                  categories={db.categories}
                  restaurant={db.restaurant}
                  activeShift={activeShift}
                  recentInvoices={db.invoices}
                  canDiscount={permissions.action_discount}
                  canVoidItem={permissions.action_void_item}
                  onCompleteSale={(params) => {
                    const res = posService.createInvoice(db, {
                      cashier: activeCashier,
                      ...params,
                    });
                    if (!res.error && res.invoice) {
                      setDb(res.db);
                      return { invoice: res.invoice };
                    }
                    return { error: res.error };
                  }}
                  onPreviewInvoice={(inv) => setPreviewSale(inv)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'returns' && (
                <ReturnsScreen
                  invoices={db.invoices}
                  returns={db.returns}
                  restaurant={db.restaurant}
                  activeShift={activeShift}
                  canCreateReturn={permissions.action_create_return}
                  getPreviouslyReturnedQty={(origId, itemId) =>
                    posService.getPreviouslyReturnedQty(db, origId, itemId)
                  }
                  onCreateReturn={(params) => {
                    const res = posService.createReturn(db, {
                      cashier: activeCashier,
                      ...params,
                    });
                    if (!res.error && res.returnInvoice) {
                      setDb(res.db);
                      return { returnInvoice: res.returnInvoice };
                    }
                    return { error: res.error };
                  }}
                  onPreviewReturn={(ret) => setPreviewReturn(ret)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsScreen
                  activeSubTab={reportSubTab}
                  onChangeSubTab={setReportSubTab}
                  permissions={permissions}
                  restaurant={db.restaurant}
                  cashiers={db.cashiers}
                  shifts={db.shifts}
                  invoices={db.invoices}
                  returns={db.returns}
                  cashMovements={db.cashMovements}
                  activeShift={activeShift}
                  onAddCashMovement={(type, amount, desc) => {
                    const res = posService.addManualCashMovement(db, activeCashier, type, amount, desc);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onOpenShift={(openingFloat, notes) => {
                    const res = posService.openShift(db, activeCashier, openingFloat, notes);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onCloseShift={(shiftId, countedCash, notes) => {
                    const res = posService.closeShift(db, shiftId, activeCashier, countedCash, notes);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onPreviewSale={(inv) => setPreviewSale(inv)}
                  onPreviewReturn={(ret) => setPreviewReturn(ret)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'cashiers' && (
                <CashiersScreen
                  cashiers={db.cashiers}
                  activeCashierId={db.activeCashierId}
                  nextCode={posService.getNextCashierCode(db)}
                  onSaveCashier={(payload) => {
                    const res = posService.saveCashier(db, payload);
                    if (!res.error) setDb(res.db);
                    return { cashier: res.cashier, error: res.error };
                  }}
                  onUpdateCashier={(id, payload) => {
                    const res = posService.updateCashier(db, id, payload);
                    if (!res.error) setDb(res.db);
                    return { error: res.error };
                  }}
                  onSwitchActiveCashier={(cashierId) => {
                    setDb(posService.setActiveCashier(db, cashierId));
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'permissions' && (
                <PermissionsScreen
                  rolePermissions={db.rolePermissions}
                  cashiers={db.cashiers}
                  onUpdateRolePermission={(role: CashierRole, key: PermissionKey, value: boolean) => {
                    setDb(posService.updateRolePermission(db, role, key, value));
                  }}
                  onUpdateCashierOverride={(cashierId, key, value) => {
                    setDb(posService.updateCashierPermissionOverride(db, cashierId, key, value));
                  }}
                  onResetCashierOverrides={(cashierId) => {
                    setDb(posService.resetCashierOverrides(db, cashierId));
                  }}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals & Notifications */}
      <ReceiptModal
        restaurant={db.restaurant}
        saleInvoice={previewSale}
        returnInvoice={previewReturn}
        onClose={() => {
          setPreviewSale(null);
          setPreviewReturn(null);
        }}
      />

      <BackupModal
        open={backupModalOpen}
        db={db}
        canBackup={permissions.action_backup}
        onClose={() => setBackupModalOpen(false)}
        onExportBackup={handleExportBackup}
        onRestoreBackup={handleRestoreBackup}
        onResetSeed={handleResetSeed}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
