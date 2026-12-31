import { useMemo, useState } from 'react';
import {
  Printer,
  FileDown,
  FileSpreadsheet,
  Wallet,
  Clock,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  Lock,
  PlayCircle,
  StopCircle,
  RotateCcw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  CASH_MOVEMENT_LABELS,
  PAYMENT_METHOD_LABELS,
  type Cashier,
  type CashMovement,
  type PermissionMatrix,
  type ReportFilter,
  type ReportSubTab,
  type RestaurantInfo,
  type ReturnInvoice,
  type SalesInvoice,
  type SearchInvoiceType,
  type Shift,
} from '../../types/pos';
import {
  exportToCsv,
  formatCurrency,
  formatDateOnly,
  formatDateTime,
  formatNumber,
  toInputDate,
  triggerSheetPrint,
} from '../../utils/format';
import { calculateShiftVariance } from '../../services/posMath';

interface ReportsScreenProps {
  activeSubTab: ReportSubTab;
  onChangeSubTab: (tab: ReportSubTab) => void;
  permissions: PermissionMatrix;
  restaurant: RestaurantInfo;
  cashiers: Cashier[];
  shifts: Shift[];
  invoices: SalesInvoice[];
  returns: ReturnInvoice[];
  cashMovements: CashMovement[];
  activeShift: Shift | undefined;
  onAddCashMovement: (
    type: 'cash_in' | 'cash_out',
    amount: number,
    description: string
  ) => { error?: string } | Promise<{ error?: string }>;
  onOpenShift: (openingFloat: number, notes: string) => { error?: string } | Promise<{ error?: string }>;
  onCloseShift: (
    shiftId: string,
    countedCash: number,
    notes: string
  ) => { error?: string } | Promise<{ error?: string }>;
  onPreviewSale: (inv: SalesInvoice) => void;
  onPreviewReturn: (ret: ReturnInvoice) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ReportsScreen({
  activeSubTab,
  onChangeSubTab,
  permissions,
  restaurant,
  cashiers,
  shifts,
  invoices,
  returns,
  cashMovements,
  activeShift,
  onAddCashMovement,
  onOpenShift,
  onCloseShift,
  onPreviewSale,
  onPreviewReturn,
  onNotify,
}: ReportsScreenProps) {
  const defaultFrom = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toInputDate(d);
  }, []);
  const defaultTo = useMemo(() => toInputDate(new Date()), []);

  const [filter, setFilter] = useState<ReportFilter>({
    dateFrom: defaultFrom,
    dateTo: defaultTo,
    cashierId: 'all',
    invoiceNumber: '',
    searchType: 'all',
  });

  // Cash adjustment form
  const [cashAdjType, setCashAdjType] = useState<'cash_in' | 'cash_out'>('cash_out');
  const [cashAdjAmount, setCashAdjAmount] = useState('');
  const [cashAdjDesc, setCashAdjDesc] = useState('');

  // Shift open / close forms
  const [openingFloatInput, setOpeningFloatInput] = useState('2000');
  const [openingNotes, setOpeningNotes] = useState('');
  const [countedCashInput, setCountedCashInput] = useState('');
  const [closingNotes, setClosingNotes] = useState('');

  const inDateRange = (iso: string) => {
    const day = iso.slice(0, 10);
    if (filter.dateFrom && day < filter.dateFrom) return false;
    if (filter.dateTo && day > filter.dateTo) return false;
    return true;
  };

  const resetFilters = () =>
    setFilter({
      dateFrom: defaultFrom,
      dateTo: defaultTo,
      cashierId: 'all',
      invoiceNumber: '',
      searchType: 'all',
    });

  // Filtered invoices & returns
  const filteredSales = useMemo(() => {
    if (filter.searchType === 'return') return [];
    const invQ = filter.invoiceNumber.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (!inDateRange(inv.createdAt)) return false;
      if (filter.cashierId !== 'all' && inv.cashierId !== filter.cashierId) return false;
      if (invQ && !inv.invoiceNumber.toLowerCase().includes(invQ)) return false;
      return true;
    });
  }, [invoices, filter]);

  const filteredReturns = useMemo(() => {
    if (filter.searchType === 'sale') return [];
    const invQ = filter.invoiceNumber.trim().toLowerCase();
    return returns.filter((ret) => {
      if (!inDateRange(ret.createdAt)) return false;
      if (filter.cashierId !== 'all' && ret.cashierId !== filter.cashierId) return false;
      if (
        invQ &&
        !ret.returnNumber.toLowerCase().includes(invQ) &&
        !ret.originalInvoiceNumber.toLowerCase().includes(invQ)
      ) {
        return false;
      }
      return true;
    });
  }, [returns, filter]);

  const filteredMovements = useMemo(() => {
    const invQ = filter.invoiceNumber.trim().toLowerCase();
    return cashMovements
      .filter((mv) => {
        if (!inDateRange(mv.createdAt)) return false;
        if (filter.cashierId !== 'all' && mv.cashierId !== filter.cashierId) return false;
        if (filter.searchType === 'sale' && mv.type !== 'sale_cash') return false;
        if (filter.searchType === 'return' && mv.type !== 'return_cash') return false;
        if (invQ && !(mv.referenceNumber || '').toLowerCase().includes(invQ)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [cashMovements, filter]);

  const filteredShifts = useMemo(() => {
    return shifts
      .filter((s) => {
        if (!inDateRange(s.openedAt)) return false;
        if (filter.cashierId !== 'all' && s.cashierId !== filter.cashierId) return false;
        return true;
      })
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  }, [shifts, filter]);

  // Metrics
  const cashMetrics = useMemo(() => {
    const inflows = filteredMovements.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
    const outflows = filteredMovements.filter((m) => m.amount < 0).reduce((s, m) => s + Math.abs(m.amount), 0);
    const net = inflows - outflows;
    return { inflows, outflows, net };
  }, [filteredMovements]);

  const salesMetrics = useMemo(() => {
    const grossSales = filteredSales.reduce((s, i) => s + i.total, 0);
    const totalReturns = filteredReturns.reduce((s, r) => s + r.totalRefund, 0);
    const netRevenue = grossSales - totalReturns;
    const totalVat = filteredSales.reduce((s, i) => s + i.vatAmount, 0) - filteredReturns.reduce((s, r) => s + r.vatRefund, 0);
    const totalDiscount = filteredSales.reduce((s, i) => s + i.discountAmount, 0);
    return { grossSales, totalReturns, netRevenue, totalVat, totalDiscount };
  }, [filteredSales, filteredReturns]);

  const chartData = useMemo(() => {
    const map: Record<string, { date: string; sales: number; returns: number }> = {};
    for (const inv of filteredSales) {
      const key = inv.createdAt.slice(0, 10);
      if (!map[key]) map[key] = { date: key.slice(5), sales: 0, returns: 0 };
      map[key].sales = Math.round((map[key].sales + inv.total) * 100) / 100;
    }
    for (const ret of filteredReturns) {
      const key = ret.createdAt.slice(0, 10);
      if (!map[key]) map[key] = { date: key.slice(5), sales: 0, returns: 0 };
      map[key].returns = Math.round((map[key].returns + ret.totalRefund) * 100) / 100;
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  }, [filteredSales, filteredReturns]);

  const unifiedDocs = useMemo(() => {
    const docs: Array<
      | { kind: 'sale'; date: string; ref: string; cashier: string; amount: number; method: string; raw: SalesInvoice }
      | { kind: 'return'; date: string; ref: string; origRef: string; cashier: string; amount: number; method: string; raw: ReturnInvoice }
    > = [];
    for (const s of filteredSales) {
      docs.push({
        kind: 'sale',
        date: s.createdAt,
        ref: s.invoiceNumber,
        cashier: s.cashierName,
        amount: s.total,
        method: PAYMENT_METHOD_LABELS[s.paymentMethod],
        raw: s,
      });
    }
    for (const r of filteredReturns) {
      docs.push({
        kind: 'return',
        date: r.createdAt,
        ref: r.returnNumber,
        origRef: r.originalInvoiceNumber,
        cashier: r.cashierName,
        amount: -r.totalRefund,
        method: r.refundMethod === 'cash' ? 'نقدي' : 'بطاقة',
        raw: r,
      });
    }
    return docs.sort((a, b) => b.date.localeCompare(a.date));
  }, [filteredSales, filteredReturns]);

  const handleManualCashSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(cashAdjAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('error', 'يرجى إدخال مبلغ صحيح.');
      return;
    }
    const res = await onAddCashMovement(cashAdjType, amt, cashAdjDesc);
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', cashAdjType === 'cash_in' ? 'تم تسجيل التوريد النقدي.' : 'تم تسجيل المصروف/السحب النقدي.');
    setCashAdjAmount('');
    setCashAdjDesc('');
  };

  const handleOpenShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(openingFloatInput);
    const res = await onOpenShift(Number.isFinite(val) ? val : 0, openingNotes);
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', 'تم فتح وردية عمل جديدة بنجاح.');
    setOpeningNotes('');
  };

  const handleCloseShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    const val = parseFloat(countedCashInput);
    if (!Number.isFinite(val) || val < 0) {
      onNotify('error', 'يرجى إدخال النقدية الفعلية في الدرج.');
      return;
    }
    const res = await onCloseShift(activeShift.id, val, closingNotes);
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', 'تم إغلاق الوردية وحفظ تقرير الجرد.');
    setCountedCashInput('');
    setClosingNotes('');
  };

  const handlePrint = () => {
    if (!permissions.action_print_export) {
      onNotify('error', 'ليس لديك صلاحية الطباعة أو التصدير.');
      return;
    }
    triggerSheetPrint();
  };

  const handleExportPdf = () => {
    if (!permissions.action_print_export) {
      onNotify('error', 'ليس لديك صلاحية تصدير PDF.');
      return;
    }
    onNotify('info', 'اختر "حفظ بتنسيق PDF" من نافذة الطباعة لحفظ التقرير.');
    setTimeout(() => triggerSheetPrint(), 150);
  };

  const handleExportCsv = () => {
    if (!permissions.action_print_export) {
      onNotify('error', 'ليس لديك صلاحية التصدير.');
      return;
    }
    if (activeSubTab === 'cash') {
      exportToCsv(
        'تقرير_النقدية_الرضوان',
        ['التاريخ', 'نوع الحركة', 'رقم المرجع', 'البيان', 'الكاشير', 'المبلغ'],
        filteredMovements.map((m) => [
          formatDateTime(m.createdAt),
          CASH_MOVEMENT_LABELS[m.type],
          m.referenceNumber || '—',
          m.description,
          m.cashierName,
          m.amount.toFixed(2),
        ])
      );
    } else if (activeSubTab === 'shifts') {
      exportToCsv(
        'تقرير_الورديات_الرضوان',
        ['رقم الوردية', 'الكاشير', 'الحالة', 'الفتح', 'الإغلاق', 'الافتتاحي', 'المتوقع', 'الفعلي', 'الفرق', 'المبيعات', 'المرتجعات'],
        filteredShifts.map((s) => [
          s.shiftNumber,
          s.cashierName,
          s.status === 'open' ? 'مفتوحة' : 'مغلقة',
          formatDateTime(s.openedAt),
          s.closedAt ? formatDateTime(s.closedAt) : '—',
          s.openingFloat.toFixed(2),
          s.expectedCash.toFixed(2),
          s.countedCash?.toFixed(2) ?? '—',
          s.variance?.toFixed(2) ?? '—',
          s.totalSales.toFixed(2),
          s.totalReturns.toFixed(2),
        ])
      );
    } else {
      exportToCsv(
        'تقرير_المبيعات_الرضوان',
        ['النوع', 'رقم المستند', 'التاريخ', 'الكاشير', 'طريقة الدفع', 'المبلغ'],
        unifiedDocs.map((d) => [
          d.kind === 'sale' ? 'فاتورة بيع' : 'فاتورة مرتجع',
          d.ref,
          formatDateTime(d.date),
          d.cashier,
          d.method,
          d.amount.toFixed(2),
        ])
      );
    }
    onNotify('success', 'تم تصدير التقرير بنجاح بصيغة CSV.');
  };

  const subTabs: { id: ReportSubTab; label: string; allowed: boolean; icon: typeof Wallet }[] = [
    { id: 'cash', label: 'النقدية', allowed: permissions.report_cash, icon: Wallet },
    { id: 'shifts', label: 'الوردية', allowed: permissions.report_shifts, icon: Clock },
    { id: 'sales', label: 'المبيعات', allowed: permissions.report_sales, icon: TrendingUp },
  ];

  const currentTabAllowed = subTabs.find((t) => t.id === activeSubTab)?.allowed ?? false;
  const liveVariance =
    activeShift && countedCashInput.trim() !== ''
      ? calculateShiftVariance(activeShift.expectedCash, parseFloat(countedCashInput) || 0)
      : null;

  return (
    <div className="space-y-5">
      {/* Sub-tabs header & export buttons */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={!tab.allowed}
                onClick={() => onChangeSubTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-amber-700 text-white dark:bg-amber-600'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            disabled={!permissions.action_print_export}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A21] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!permissions.action_print_export}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A21] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>تصدير PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!permissions.action_print_export}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A21] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
        </div>
      </div>

      {/* Shared Filter Bar */}
      <div className="no-print rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
              التاريخ من
            </label>
            <input
              type="date"
              value={filter.dateFrom}
              onChange={(e) => setFilter((f) => ({ ...f, dateFrom: e.target.value }))}
              className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
              التاريخ إلى
            </label>
            <input
              type="date"
              value={filter.dateTo}
              onChange={(e) => setFilter((f) => ({ ...f, dateTo: e.target.value }))}
              className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
              اسم الكاشير
            </label>
            <select
              value={filter.cashierId}
              onChange={(e) => setFilter((f) => ({ ...f, cashierId: e.target.value }))}
              className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100"
            >
              <option value="all">جميع الكاشيرين</option>
              {cashiers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
              رقم فاتورة البيع
            </label>
            <input
              type="text"
              value={filter.invoiceNumber}
              onChange={(e) => setFilter((f) => ({ ...f, invoiceNumber: e.target.value }))}
              placeholder="مثال: INV-1005"
              className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
              نوع البحث
            </label>
            <select
              value={filter.searchType}
              onChange={(e) =>
                setFilter((f) => ({ ...f, searchType: e.target.value as SearchInvoiceType }))
              }
              className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100"
            >
              <option value="all">الكل (بيع ومرتجع)</option>
              <option value="sale">فاتورة بيع</option>
              <option value="return">فاتورة مرتجع</option>
            </select>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة تعيين</span>
          </button>
        </div>
      </div>

      {!currentTabAllowed ? (
        <div className="rounded-xl p-12 text-center bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] text-zinc-500 dark:text-zinc-400 space-y-2">
          <Lock className="w-8 h-8 mx-auto opacity-50" />
          <div className="text-sm font-bold">هذا التقرير غير متاح ضمن صلاحياتك الحالية</div>
        </div>
      ) : (
        <div id="printable-sheet-area" className="space-y-5">
          {/* Print heading */}
          <div className="hidden print-only border-b border-zinc-300 pb-3">
            <h1 className="text-lg font-bold">
              {restaurant.name} — تقرير{' '}
              {activeSubTab === 'cash'
                ? 'النقدية'
                : activeSubTab === 'shifts'
                ? 'الورديات'
                : 'المبيعات'}
            </h1>
            <p className="text-xs text-zinc-600">
              الفترة: {filter.dateFrom} إلى {filter.dateTo} · تاريخ الطباعة:{' '}
              {formatDateOnly(new Date().toISOString())}
            </p>
          </div>

          {/* ================= CASH REPORT ================= */}
          {activeSubTab === 'cash' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">الرصيد المتوقع بالدرج الآن</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                    {formatCurrency(activeShift?.expectedCash || 0, restaurant.currency)}
                  </div>
                </div>
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">إجمالي الداخل (الفترة)</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                    {formatCurrency(cashMetrics.inflows, restaurant.currency)}
                  </div>
                </div>
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">إجمالي الخارج / المرتجع</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-red-700 dark:text-red-400 mt-1">
                    {formatCurrency(cashMetrics.outflows, restaurant.currency)}
                  </div>
                </div>
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">صافي الحركة النقدية</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
                    {formatCurrency(cashMetrics.net, restaurant.currency)}
                  </div>
                </div>
              </div>

              {permissions.action_cash_adjust && activeShift && (
                <form
                  onSubmit={handleManualCashSubmit}
                  className="no-print rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] flex flex-wrap items-end gap-3"
                >
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      نوع الحركة اليدوية
                    </label>
                    <select
                      value={cashAdjType}
                      onChange={(e) => setCashAdjType(e.target.value as 'cash_in' | 'cash_out')}
                      className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="cash_out">سحب / مصروف من الدرج</option>
                      <option value="cash_in">توريد نقدي للدرج</option>
                    </select>
                  </div>
                  <div className="w-36">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      المبلغ ({restaurant.currency})
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={cashAdjAmount}
                      onChange={(e) => setCashAdjAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono font-bold text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      البيان / السبب
                    </label>
                    <input
                      type="text"
                      value={cashAdjDesc}
                      onChange={(e) => setCashAdjDesc(e.target.value)}
                      placeholder="مثال: شراء مستلزمات مطبخ أو توريد فكة"
                      className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    تسجيل الحركة
                  </button>
                </form>
              )}

              <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right border-collapse">
                    <thead className="bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-300">
                      <tr>
                        <th className="py-3 px-4">التاريخ والوقت</th>
                        <th className="py-3 px-3">نوع الحركة</th>
                        <th className="py-3 px-3">رقم المرجع</th>
                        <th className="py-3 px-3">البيان</th>
                        <th className="py-3 px-3">الكاشير</th>
                        <th className="py-3 px-4 text-left">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
                      {filteredMovements.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-zinc-500">
                            لا توجد حركات نقدية مطابقة للفلتر.
                          </td>
                        </tr>
                      ) : (
                        filteredMovements.map((mv) => (
                          <tr key={mv.id} className="h-11 hover:bg-zinc-50 dark:hover:bg-[#1E222B]">
                            <td className="px-4 text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                              {formatDateTime(mv.createdAt)}
                            </td>
                            <td className="px-3 text-xs font-bold">
                              <span className="inline-flex items-center gap-1">
                                {mv.amount > 0 ? (
                                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                                ) : mv.amount < 0 ? (
                                  <ArrowUpRight className="w-3.5 h-3.5 text-red-600" />
                                ) : null}
                                {CASH_MOVEMENT_LABELS[mv.type]}
                              </span>
                            </td>
                            <td className="px-3 font-mono text-xs tabular-nums">
                              {mv.referenceNumber || '—'}
                            </td>
                            <td className="px-3 text-xs text-zinc-700 dark:text-zinc-300">
                              {mv.description}
                            </td>
                            <td className="px-3 text-xs">{mv.cashierName}</td>
                            <td
                              className={`px-4 text-left font-mono font-bold tabular-nums ${
                                mv.amount > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : mv.amount < 0
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {mv.amount > 0 ? '+' : ''}
                              {formatCurrency(mv.amount, restaurant.currency)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= SHIFTS REPORT ================= */}
          {activeSubTab === 'shifts' && (
            <>
              {permissions.action_shift_control && (
                <div className="no-print rounded-xl p-5 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  {activeShift ? (
                    <form onSubmit={handleCloseShiftSubmit} className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                            الوردية المفتوحة حالياً:{' '}
                            <span className="font-mono text-amber-700 dark:text-amber-400">
                              {activeShift.shiftNumber}
                            </span>
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            بدأت في {formatDateTime(activeShift.openedAt)} · فتحها:{' '}
                            {activeShift.cashierName} · {activeShift.invoicesCount} فاتورة بيع ·{' '}
                            {activeShift.returnsCount} مرتجع
                          </p>
                        </div>
                        <div className="text-left">
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            النقدية المتوقعة بالدرج
                          </div>
                          <div className="text-xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                            {formatCurrency(activeShift.expectedCash, restaurant.currency)}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-3 border-t border-zinc-200 dark:border-[#282D38]">
                        <div className="md:col-span-3">
                          <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                            النقدية الفعلية عند الجرد
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={countedCashInput}
                            onChange={(e) => setCountedCashInput(e.target.value)}
                            placeholder={formatNumber(activeShift.expectedCash)}
                            className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <div className="text-[11px] text-zinc-500 mb-1">الفرق (زيادة / عجز)</div>
                          <div
                            className={`h-10 flex items-center font-mono font-bold tabular-nums text-sm ${
                              liveVariance === null
                                ? 'text-zinc-400'
                                : liveVariance === 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : liveVariance > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {liveVariance === null
                              ? '—'
                              : `${liveVariance > 0 ? '+' : ''}${formatCurrency(
                                  liveVariance,
                                  restaurant.currency
                                )}`}
                          </div>
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                            ملاحظات الإغلاق
                          </label>
                          <input
                            type="text"
                            value={closingNotes}
                            onChange={(e) => setClosingNotes(e.target.value)}
                            placeholder="أي ملاحظات على جرد الصندوق..."
                            className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <button
                            type="submit"
                            className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer"
                          >
                            <StopCircle className="w-4 h-4" />
                            <span>إغلاق الوردية</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleOpenShiftSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                      <div className="md:col-span-3">
                        <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                          العهدة الافتتاحية ({restaurant.currency})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="10"
                          value={openingFloatInput}
                          onChange={(e) => setOpeningFloatInput(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                      <div className="md:col-span-6">
                        <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                          ملاحظات الوردية
                        </label>
                        <input
                          type="text"
                          value={openingNotes}
                          onChange={(e) => setOpeningNotes(e.target.value)}
                          placeholder="مثال: وردية مسائية - الفرع الرئيسي"
                          className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <button
                          type="submit"
                          className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer"
                        >
                          <PlayCircle className="w-4 h-4" />
                          <span>فتح وردية جديدة</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right border-collapse">
                    <thead className="bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] font-bold text-zinc-600 dark:text-zinc-300">
                      <tr>
                        <th className="py-3 px-4">رقم الوردية</th>
                        <th className="py-3 px-3">الكاشير</th>
                        <th className="py-3 px-3">الحالة</th>
                        <th className="py-3 px-3">الفتح</th>
                        <th className="py-3 px-3 text-left">الافتتاحي</th>
                        <th className="py-3 px-3 text-left">المبيعات</th>
                        <th className="py-3 px-3 text-left">المرتجعات</th>
                        <th className="py-3 px-3 text-left">المتوقع</th>
                        <th className="py-3 px-3 text-left">الفعلي</th>
                        <th className="py-3 px-4 text-left">الفرق</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
                      {filteredShifts.map((s) => (
                        <tr key={s.id} className="h-11 hover:bg-zinc-50 dark:hover:bg-[#1E222B]">
                          <td className="px-4 font-mono font-bold tabular-nums">{s.shiftNumber}</td>
                          <td className="px-3 font-semibold">{s.cashierName}</td>
                          <td className="px-3 font-bold">
                            <span
                              className={
                                s.status === 'open'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }
                            >
                              {s.status === 'open' ? 'مفتوحة' : 'مغلقة'}
                            </span>
                          </td>
                          <td className="px-3 tabular-nums text-zinc-500">
                            {formatDateTime(s.openedAt)}
                          </td>
                          <td className="px-3 text-left font-mono tabular-nums">
                            {formatNumber(s.openingFloat)}
                          </td>
                          <td className="px-3 text-left font-mono tabular-nums font-semibold">
                            {formatNumber(s.totalSales)}
                          </td>
                          <td className="px-3 text-left font-mono tabular-nums text-red-700 dark:text-red-400">
                            {formatNumber(s.totalReturns)}
                          </td>
                          <td className="px-3 text-left font-mono tabular-nums font-bold">
                            {formatNumber(s.expectedCash)}
                          </td>
                          <td className="px-3 text-left font-mono tabular-nums">
                            {s.countedCash !== undefined ? formatNumber(s.countedCash) : '—'}
                          </td>
                          <td
                            className={`px-4 text-left font-mono tabular-nums font-bold ${
                              s.variance === undefined
                                ? 'text-zinc-400'
                                : s.variance === 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : s.variance > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {s.variance !== undefined
                              ? `${s.variance > 0 ? '+' : ''}${formatNumber(s.variance)}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= SALES REPORT ================= */}
          {activeSubTab === 'sales' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">إجمالي المبيعات</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-zinc-900 dark:text-white mt-1">
                    {formatCurrency(salesMetrics.grossSales, restaurant.currency)}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                    {filteredSales.length} فاتورة بيع
                  </div>
                </div>
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">إجمالي المرتجعات</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-red-700 dark:text-red-400 mt-1">
                    {formatCurrency(salesMetrics.totalReturns, restaurant.currency)}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                    {filteredReturns.length} فاتورة مرتجع
                  </div>
                </div>
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">صافي الإيرادات</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                    {formatCurrency(salesMetrics.netRevenue, restaurant.currency)}
                  </div>
                </div>
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">صافي الضريبة / الخصومات</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                    {formatCurrency(salesMetrics.totalVat, restaurant.currency)}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5 font-mono tabular-nums">
                    خصومات: {formatNumber(salesMetrics.totalDiscount)}
                  </div>
                </div>
              </div>

              {chartData.length > 0 && (
                <div className="rounded-xl p-4 bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38]">
                  <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mb-3">
                    المبيعات مقابل المرتجعات حسب اليوم
                  </div>
                  <div className="h-[230px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#71717a' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#71717a' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#18181b',
                            borderColor: '#27272a',
                            borderRadius: '8px',
                            color: '#fafafa',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="sales" name="المبيعات" fill="#B45309" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="returns" name="المرتجعات" fill="#DC2626" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right border-collapse">
                    <thead className="bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-300">
                      <tr>
                        <th className="py-3 px-4">نوع المستند</th>
                        <th className="py-3 px-3">رقم المستند</th>
                        <th className="py-3 px-3">التاريخ والوقت</th>
                        <th className="py-3 px-3">الكاشير</th>
                        <th className="py-3 px-3">طريقة الدفع</th>
                        <th className="py-3 px-3 text-left">القيمة</th>
                        <th className="py-3 px-4 text-center no-print">إيصال</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
                      {unifiedDocs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-zinc-500">
                            لا توجد فواتير أو مرتجعات مطابقة لخيارات البحث.
                          </td>
                        </tr>
                      ) : (
                        unifiedDocs.map((doc) => (
                          <tr key={`${doc.kind}-${doc.ref}`} className="h-11 hover:bg-zinc-50 dark:hover:bg-[#1E222B]">
                            <td className="px-4 text-xs font-bold">
                              <span
                                className={
                                  doc.kind === 'sale'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-red-700 dark:text-red-400'
                                }
                              >
                                {doc.kind === 'sale' ? 'فاتورة بيع' : 'فاتورة مرتجع'}
                              </span>
                            </td>
                            <td className="px-3 font-mono text-xs font-bold tabular-nums">
                              {doc.ref}
                              {doc.kind === 'return' && (
                                <span className="text-zinc-500 font-normal mr-1.5">
                                  ({doc.origRef})
                                </span>
                              )}
                            </td>
                            <td className="px-3 text-xs tabular-nums text-zinc-500">
                              {formatDateTime(doc.date)}
                            </td>
                            <td className="px-3 text-xs">{doc.cashier}</td>
                            <td className="px-3 text-xs text-zinc-600 dark:text-zinc-400">
                              {doc.method}
                            </td>
                            <td
                              className={`px-3 text-left font-mono font-bold tabular-nums ${
                                doc.kind === 'sale'
                                  ? 'text-zinc-900 dark:text-zinc-100'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {formatCurrency(doc.amount, restaurant.currency)}
                            </td>
                            <td className="px-4 text-center no-print">
                              <button
                                type="button"
                                onClick={() =>
                                  doc.kind === 'sale'
                                    ? onPreviewSale(doc.raw)
                                    : onPreviewReturn(doc.raw)
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>عرض</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
