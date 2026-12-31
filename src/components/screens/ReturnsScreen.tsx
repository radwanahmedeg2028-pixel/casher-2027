import { useMemo, useState } from 'react';
import {
  Search,
  RotateCcw,
  Lock,
  CheckCircle2,
  Printer,
  AlertCircle,
} from 'lucide-react';
import type {
  RestaurantInfo,
  ReturnInvoice,
  ReturnLine,
  SalesInvoice,
  Shift,
} from '../../types/pos';
import { calcLineTotal, calculateReturnTotals } from '../../services/posMath';
import { formatCurrency, formatDateTime, formatNumber } from '../../utils/format';

interface ReturnsScreenProps {
  invoices: SalesInvoice[];
  returns: ReturnInvoice[];
  restaurant: RestaurantInfo;
  activeShift: Shift | undefined;
  canCreateReturn: boolean;
  getPreviouslyReturnedQty: (originalInvoiceId: string, itemId: string) => number;
  onCreateReturn: (params: {
    originalInvoice: SalesInvoice;
    lines: ReturnLine[];
    refundMethod: 'cash' | 'card';
    reason: string;
  }) =>
    | { returnInvoice?: ReturnInvoice; error?: string }
    | Promise<{ returnInvoice?: ReturnInvoice; error?: string }>;
  onPreviewReturn: (ret: ReturnInvoice) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ReturnsScreen({
  invoices,
  returns,
  restaurant,
  activeShift,
  canCreateReturn,
  getPreviouslyReturnedQty,
  onCreateReturn,
  onPreviewReturn,
  onNotify,
}: ReturnsScreenProps) {
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [refundMethod, setRefundMethod] = useState<'cash' | 'card'>('cash');
  const [reason, setReason] = useState('');

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return invoices.filter(
      (inv) =>
        !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.cashierName.toLowerCase().includes(q)
    );
  }, [invoices, invoiceSearch]);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId),
    [invoices, selectedInvoiceId]
  );

  const handleSelectInvoice = (invId: string) => {
    setSelectedInvoiceId(invId);
    setReturnQuantities({});
    setReason('');
  };

  const returnLines: ReturnLine[] = useMemo(() => {
    if (!selectedInvoice) return [];
    return selectedInvoice.lines.map((line) => {
      const prev = getPreviouslyReturnedQty(selectedInvoice.id, line.itemId);
      const maxReturn = Math.max(0, line.quantity - prev);
      const qty = Math.min(maxReturn, Math.max(0, returnQuantities[line.itemId] || 0));
      return {
        itemId: line.itemId,
        code: line.code,
        name: line.name,
        unitPrice: line.unitPrice,
        soldQuantity: line.quantity,
        quantity: qty,
        lineTotal: calcLineTotal(line.unitPrice, qty),
      };
    });
  }, [selectedInvoice, returnQuantities, getPreviouslyReturnedQty]);

  const refundCalc = useMemo(() => {
    if (!selectedInvoice) return null;
    return calculateReturnTotals(selectedInvoice, returnLines);
  }, [selectedInvoice, returnLines]);

  const handleReturnAll = () => {
    if (!selectedInvoice) return;
    const next: Record<string, number> = {};
    for (const line of selectedInvoice.lines) {
      const prev = getPreviouslyReturnedQty(selectedInvoice.id, line.itemId);
      next[line.itemId] = Math.max(0, line.quantity - prev);
    }
    setReturnQuantities(next);
  };

  const handleSubmitReturn = async () => {
    if (!canCreateReturn) {
      onNotify('error', 'ليس لديك صلاحية تنفيذ فواتير المرتجع.');
      return;
    }
    if (!activeShift) {
      onNotify('error', 'يجب فتح وردية قبل تسجيل المرتجع.');
      return;
    }
    if (!selectedInvoice) {
      onNotify('error', 'اختر فاتورة بيع أولاً.');
      return;
    }
    const chosen = returnLines.filter((l) => l.quantity > 0);
    if (chosen.length === 0) {
      onNotify('error', 'حدد كمية مرتجع لصنف واحد على الأقل.');
      return;
    }
    if (!reason.trim()) {
      onNotify('error', 'يرجى كتابة سبب المرتجع.');
      return;
    }
    const res = await onCreateReturn({
      originalInvoice: selectedInvoice,
      lines: chosen,
      refundMethod,
      reason,
    });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    if (res.returnInvoice) {
      onNotify('success', `تم تسجيل المرتجع ${res.returnInvoice.returnNumber} وربطه بالفاتورة ${selectedInvoice.invoiceNumber}.`);
      setReturnQuantities({});
      setReason('');
      onPreviewReturn(res.returnInvoice);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            فاتورة مرتجع مبيعات
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
            اختر فاتورة بيع سابقة لإرجاع أصناف كلياً أو جزئياً وتحديث الوردية وتقارير النقدية تلقائياً
          </p>
        </div>
        {!canCreateReturn && (
          <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
            <Lock className="w-3.5 h-3.5" />
            <span>صلاحيتك تسمح بالمعاينة فقط ولا تشمل تنفيذ المرتجعات</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Invoice Selector Column */}
        <div className="lg:col-span-4 rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-[#282D38] space-y-3">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
              اختر رقم فاتورة البيع
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                placeholder="بحث برقم الفاتورة أو الكاشير..."
                className="w-full h-9 pr-9 pl-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/35 focus:border-amber-600"
              />
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-zinc-200/80 dark:divide-[#282D38]">
            {filteredInvoices.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                لا توجد فواتير مطابقة.
              </div>
            ) : (
              filteredInvoices.map((inv) => {
                const isSelected = selectedInvoiceId === inv.id;
                const invReturns = returns.filter((r) => r.originalInvoiceId === inv.id);
                const fullyReturned = inv.lines.every(
                  (line) => getPreviouslyReturnedQty(inv.id, line.itemId) >= line.quantity
                );

                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => handleSelectInvoice(inv.id)}
                    className={`w-full p-3.5 text-right transition-colors cursor-pointer block ${
                      isSelected
                        ? 'bg-amber-600/12 dark:bg-amber-500/15'
                        : 'hover:bg-zinc-50 dark:hover:bg-[#1E222B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold tabular-nums text-sm text-zinc-900 dark:text-zinc-100">
                        {inv.invoiceNumber}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-sm text-amber-700 dark:text-amber-400">
                        {formatCurrency(inv.total, restaurant.currency)}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                      {inv.cashierName} · {formatDateTime(inv.createdAt)}
                    </div>
                    {(invReturns.length > 0 || fullyReturned) && (
                      <div className="text-[11px] font-semibold text-red-700 dark:text-red-400 mt-1">
                        {fullyReturned
                          ? 'مرتجعة بالكامل'
                          : `مرتجع جزئي (${invReturns.length} إيصال)`}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Return Form & Items */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
            {!selectedInvoice ? (
              <div className="p-14 text-center text-zinc-500 dark:text-zinc-400 space-y-2">
                <RotateCcw className="w-8 h-8 mx-auto opacity-45" />
                <div className="text-sm font-semibold">
                  اختر فاتورة بيع من القائمة الجانبية لتحميل أصنافها وكمياتها
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38]">
                  <div>
                    <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      أصناف الفاتورة{' '}
                      <span className="font-mono text-amber-700 dark:text-amber-400">
                        {selectedInvoice.invoiceNumber}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      الكاشير: {selectedInvoice.cashierName} · الإجمالي الأصلي:{' '}
                      {formatCurrency(selectedInvoice.total, restaurant.currency)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleReturnAll}
                    disabled={!canCreateReturn}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                  >
                    تحديد المرتجع الكلي
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right border-collapse">
                    <thead className="bg-zinc-50/60 dark:bg-[#12151B]/60 border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-300">
                      <tr>
                        <th className="py-2.5 px-4">الصنف</th>
                        <th className="py-2.5 px-3 text-left">السعر</th>
                        <th className="py-2.5 px-3 text-center">المباع</th>
                        <th className="py-2.5 px-3 text-center">سبق إرجاعه</th>
                        <th className="py-2.5 px-3 text-center">المتاح للإرجاع</th>
                        <th className="py-2.5 px-3 text-center w-28">كمية المرتجع</th>
                        <th className="py-2.5 px-4 text-left">قيمة المرتجع</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
                      {selectedInvoice.lines.map((line) => {
                        const prev = getPreviouslyReturnedQty(selectedInvoice.id, line.itemId);
                        const remaining = Math.max(0, line.quantity - prev);
                        const qty = returnQuantities[line.itemId] || 0;
                        return (
                          <tr key={line.itemId} className="h-12">
                            <td className="px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                              <div>{line.name}</div>
                              <div className="text-[11px] font-mono text-zinc-500">{line.code}</div>
                            </td>
                            <td className="px-3 text-left font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                              {formatNumber(line.unitPrice)}
                            </td>
                            <td className="px-3 text-center font-mono tabular-nums">
                              {line.quantity}
                            </td>
                            <td className="px-3 text-center font-mono tabular-nums text-zinc-500">
                              {prev}
                            </td>
                            <td className="px-3 text-center font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {remaining}
                            </td>
                            <td className="px-3 text-center">
                              <input
                                type="number"
                                min={0}
                                max={remaining}
                                value={qty}
                                disabled={!canCreateReturn || remaining === 0}
                                onChange={(e) => {
                                  const raw = parseInt(e.target.value, 10);
                                  const clamped = Number.isFinite(raw)
                                    ? Math.min(remaining, Math.max(0, raw))
                                    : 0;
                                  setReturnQuantities((prevMap) => ({
                                    ...prevMap,
                                    [line.itemId]: clamped,
                                  }));
                                }}
                                className="w-20 h-8 px-2 text-center rounded-md bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 disabled:opacity-45"
                              />
                            </td>
                            <td className="px-4 text-left font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                              {formatNumber(calcLineTotal(line.unitPrice, qty))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="p-4 border-t border-zinc-200 dark:border-[#282D38] bg-zinc-50/70 dark:bg-[#12151B]/70 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        طريقة رد المبلغ للعميل
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setRefundMethod('cash')}
                          disabled={!canCreateReturn}
                          className={`py-2 text-xs font-bold rounded-lg border cursor-pointer ${
                            refundMethod === 'cash'
                              ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-amber-600 dark:border-amber-600'
                              : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          نقدي من الدرج
                        </button>
                        <button
                          type="button"
                          onClick={() => setRefundMethod('card')}
                          disabled={!canCreateReturn}
                          className={`py-2 text-xs font-bold rounded-lg border cursor-pointer ${
                            refundMethod === 'card'
                              ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-amber-600 dark:border-amber-600'
                              : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          إرجاع للبطاقة
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        سبب المرتجع (إلزامي)
                      </label>
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        disabled={!canCreateReturn}
                        placeholder="مثال: خطأ في الطلب أو رغبة العميل..."
                        className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div className="rounded-lg p-4 bg-white dark:bg-[#171A21] border border-zinc-200 dark:border-[#282D38] space-y-1.5 text-xs flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                        <span>قيمة الأصناف المرتجعة</span>
                        <span className="font-mono tabular-nums">
                          {formatNumber(refundCalc?.subtotal || 0)}
                        </span>
                      </div>
                      {(refundCalc?.discountRefund || 0) > 0 && (
                        <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                          <span>حصة الخصم</span>
                          <span className="font-mono tabular-nums">
                            -{formatNumber(refundCalc?.discountRefund || 0)}
                          </span>
                        </div>
                      )}
                      {(refundCalc?.serviceRefund || 0) > 0 && (
                        <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                          <span>استرداد خدمة</span>
                          <span className="font-mono tabular-nums">
                            {formatNumber(refundCalc?.serviceRefund || 0)}
                          </span>
                        </div>
                      )}
                      {(refundCalc?.vatRefund || 0) > 0 && (
                        <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                          <span>استرداد ضريبة</span>
                          <span className="font-mono tabular-nums">
                            {formatNumber(refundCalc?.vatRefund || 0)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="pt-2.5 mt-2 border-t border-zinc-200 dark:border-[#282D38] space-y-3">
                      <div className="flex justify-between items-baseline text-base font-extrabold">
                        <span className="text-zinc-900 dark:text-white">صافي المسترد</span>
                        <span className="font-mono tabular-nums text-red-700 dark:text-red-400">
                          {formatCurrency(refundCalc?.totalRefund || 0, restaurant.currency)}
                        </span>
                      </div>
                      {!activeShift && (
                        <div className="flex items-center gap-1.5 text-[11px] text-red-600 dark:text-red-400">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>يجب فتح وردية قبل اعتماد المرتجع.</span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleSubmitReturn}
                        disabled={!canCreateReturn || !activeShift || (refundCalc?.totalRefund || 0) <= 0}
                        className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>اعتماد المرتجع وإصدار الإيصال</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Recent returns history */}
          <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#12151B] text-xs font-bold text-zinc-700 dark:text-zinc-300">
              سجل فواتير المرتجع المسجلة ({returns.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead className="border-b border-zinc-200 dark:border-[#282D38] text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-4">رقم المرتجع</th>
                    <th className="py-2.5 px-3">الفاتورة الأصلية</th>
                    <th className="py-2.5 px-3">الكاشير</th>
                    <th className="py-2.5 px-3">السبب</th>
                    <th className="py-2.5 px-3 text-left">المسترد</th>
                    <th className="py-2.5 px-4 text-center">إيصال</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
                  {returns.map((ret) => (
                    <tr key={ret.id} className="h-10 hover:bg-zinc-50 dark:hover:bg-[#1E222B]">
                      <td className="px-4 font-mono font-bold tabular-nums text-red-700 dark:text-red-400">
                        {ret.returnNumber}
                      </td>
                      <td className="px-3 font-mono tabular-nums">{ret.originalInvoiceNumber}</td>
                      <td className="px-3">{ret.cashierName}</td>
                      <td className="px-3 text-zinc-600 dark:text-zinc-400 max-w-[200px] truncate">
                        {ret.reason}
                      </td>
                      <td className="px-3 text-left font-mono font-bold tabular-nums">
                        {formatCurrency(ret.totalRefund, restaurant.currency)}
                      </td>
                      <td className="px-4 text-center">
                        <button
                          type="button"
                          onClick={() => onPreviewReturn(ret)}
                          className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline font-semibold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>عرض</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
