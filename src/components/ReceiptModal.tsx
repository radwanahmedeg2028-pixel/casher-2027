import { Printer, X } from 'lucide-react';
import {
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  type RestaurantInfo,
  type ReturnInvoice,
  type SalesInvoice,
} from '../types/pos';
import { formatDateTime, formatNumber, triggerReceiptPrint } from '../utils/format';

interface ReceiptModalProps {
  restaurant: RestaurantInfo;
  saleInvoice?: SalesInvoice | null;
  returnInvoice?: ReturnInvoice | null;
  onClose: () => void;
}

/**
 * Deterministic decorative thermal barcode graphic based on invoice number.
 */
function InvoiceBarcode({ code }: { code: string }) {
  const bars: number[] = [];
  for (let i = 0; i < 42; i++) {
    const charCode = code.charCodeAt(i % code.length) || 65;
    bars.push(((charCode * (i + 3)) % 3) + 1);
  }
  return (
    <div className="flex flex-col items-center gap-1 pt-2">
      <div className="flex items-stretch justify-center gap-[1.5px] h-9 w-full max-w-[200px]">
        {bars.map((w, idx) => (
          <span
            key={idx}
            className={idx % 2 === 0 ? 'bg-black' : 'bg-transparent'}
            style={{ width: `${w}px` }}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] tracking-widest text-black/80">{code}</span>
    </div>
  );
}

export function ReceiptModal({
  restaurant,
  saleInvoice,
  returnInvoice,
  onClose,
}: ReceiptModalProps) {
  if (!saleInvoice && !returnInvoice) return null;

  const isReturn = Boolean(returnInvoice);
  const docNumber = returnInvoice ? returnInvoice.returnNumber : saleInvoice!.invoiceNumber;
  const createdAt = returnInvoice ? returnInvoice.createdAt : saleInvoice!.createdAt;
  const cashierName = returnInvoice ? returnInvoice.cashierName : saleInvoice!.cashierName;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[410px] max-h-[92vh] flex flex-col rounded-xl bg-zinc-100 dark:bg-[#171A21] border border-zinc-300 dark:border-[#282D38] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="no-print flex items-center justify-between gap-4 px-4 py-3 bg-white dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38]">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {isReturn ? 'معاينة إيصال المرتجع (80mm)' : 'معاينة الفاتورة الحرارية (80mm)'}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              {docNumber}
            </p>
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

        <div className="overflow-y-auto p-5 flex justify-center">
          {/* Actual 80mm thermal paper preview */}
          <div
            id="thermal-receipt-print-area"
            dir="rtl"
            className="w-[302px] bg-white text-black p-4 shadow-md border border-zinc-200 font-sans text-[12px] leading-snug"
          >
            <div className="text-center border-b border-dashed border-black/40 pb-3 mb-2.5">
              <div className="text-base font-extrabold tracking-tight">{restaurant.name}</div>
              <div className="text-[11px] text-black/80">{restaurant.branchName}</div>
              <div className="text-[10px] text-black/70 mt-0.5">{restaurant.address}</div>
              <div className="text-[10px] text-black/70 font-mono tabular-nums">
                تليفون: {restaurant.phone} · ر.ض: {restaurant.taxNumber}
              </div>
              <div className="mt-2 py-1 border-y border-black font-bold text-[12px]">
                {isReturn ? 'إيصال مرتجع مبيعات' : 'فاتورة ضريبية مبسطة'}
              </div>
            </div>

            <div className="space-y-1 text-[11px] border-b border-dashed border-black/40 pb-2.5 mb-2.5">
              <div className="flex justify-between">
                <span>رقم المستند:</span>
                <span className="font-mono font-bold tabular-nums">{docNumber}</span>
              </div>
              {returnInvoice && (
                <div className="flex justify-between">
                  <span>الفاتورة الأصلية:</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {returnInvoice.originalInvoiceNumber}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>التاريخ والوقت:</span>
                <span className="tabular-nums">{formatDateTime(createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>الكاشير:</span>
                <span>{cashierName}</span>
              </div>
              {saleInvoice && (
                <div className="flex justify-between">
                  <span>نوع الطلب:</span>
                  <span>
                    {ORDER_TYPE_LABELS[saleInvoice.orderType]}
                    {saleInvoice.tableNumber ? ` · طاولة ${saleInvoice.tableNumber}` : ''}
                  </span>
                </div>
              )}
              {saleInvoice?.customerName && (
                <div className="flex justify-between">
                  <span>العميل:</span>
                  <span>{saleInvoice.customerName}</span>
                </div>
              )}
            </div>

            <table className="w-full text-[11px] border-collapse border-b border-dashed border-black/40 pb-2 mb-2.5">
              <thead>
                <tr className="border-b border-black/50 text-right">
                  <th className="py-1 font-bold">الصنف</th>
                  <th className="py-1 text-center font-bold w-10">كمية</th>
                  <th className="py-1 text-left font-bold w-14">سعر</th>
                  <th className="py-1 text-left font-bold w-16">إجمالي</th>
                </tr>
              </thead>
              <tbody>
                {(returnInvoice ? returnInvoice.lines : saleInvoice!.lines).map((line, i) => (
                  <tr key={`${line.itemId}-${i}`} className="border-b border-black/10">
                    <td className="py-1.5 pr-0.5 align-top">{line.name}</td>
                    <td className="py-1.5 text-center tabular-nums font-mono align-top">
                      {line.quantity}
                    </td>
                    <td className="py-1.5 text-left tabular-nums font-mono align-top">
                      {formatNumber(line.unitPrice)}
                    </td>
                    <td className="py-1.5 text-left tabular-nums font-mono font-semibold align-top">
                      {formatNumber(line.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {saleInvoice ? (
              <div className="space-y-1 text-[11px] border-b border-dashed border-black/40 pb-2.5 mb-2.5">
                <div className="flex justify-between">
                  <span>الإجمالي قبل الضريبة والخصم</span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(saleInvoice.subtotal)}
                  </span>
                </div>
                {saleInvoice.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>
                      الخصم
                      {saleInvoice.discountType === 'percent'
                        ? ` (${saleInvoice.discountValue}%)`
                        : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatNumber(saleInvoice.discountAmount)}
                    </span>
                  </div>
                )}
                {saleInvoice.serviceEnabled && (
                  <div className="flex justify-between">
                    <span>خدمة الصالة ({saleInvoice.serviceRate}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatNumber(saleInvoice.serviceAmount)}
                    </span>
                  </div>
                )}
                {saleInvoice.vatEnabled && (
                  <div className="flex justify-between">
                    <span>ضريبة القيمة المضافة ({saleInvoice.vatRate}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatNumber(saleInvoice.vatAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 mt-1 border-t border-black text-[14px] font-extrabold">
                  <span>الإجمالي المطلوب</span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(saleInvoice.total)} {restaurant.currency}
                  </span>
                </div>
                <div className="pt-1.5 space-y-0.5 text-[11px]">
                  <div className="flex justify-between">
                    <span>طريقة الدفع:</span>
                    <span className="font-semibold">
                      {PAYMENT_METHOD_LABELS[saleInvoice.paymentMethod]}
                    </span>
                  </div>
                  {saleInvoice.cashPaid > 0 && (
                    <div className="flex justify-between">
                      <span>المدفوع نقداً:</span>
                      <span className="font-mono tabular-nums">
                        {formatNumber(saleInvoice.cashPaid)}
                      </span>
                    </div>
                  )}
                  {saleInvoice.cardPaid > 0 && (
                    <div className="flex justify-between">
                      <span>المدفوع بالبطاقة:</span>
                      <span className="font-mono tabular-nums">
                        {formatNumber(saleInvoice.cardPaid)}
                      </span>
                    </div>
                  )}
                  {saleInvoice.changeDue > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>الباقي للعميل:</span>
                      <span className="font-mono tabular-nums">
                        {formatNumber(saleInvoice.changeDue)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-1 text-[11px] border-b border-dashed border-black/40 pb-2.5 mb-2.5">
                <div className="flex justify-between">
                  <span>إجمالي الأصناف المرتجعة</span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(returnInvoice!.subtotal)}
                  </span>
                </div>
                {returnInvoice!.discountRefund > 0 && (
                  <div className="flex justify-between">
                    <span>حصة الخصم</span>
                    <span className="font-mono tabular-nums">
                      -{formatNumber(returnInvoice!.discountRefund)}
                    </span>
                  </div>
                )}
                {returnInvoice!.serviceRefund > 0 && (
                  <div className="flex justify-between">
                    <span>استرداد خدمة</span>
                    <span className="font-mono tabular-nums">
                      {formatNumber(returnInvoice!.serviceRefund)}
                    </span>
                  </div>
                )}
                {returnInvoice!.vatRefund > 0 && (
                  <div className="flex justify-between">
                    <span>استرداد ضريبة</span>
                    <span className="font-mono tabular-nums">
                      {formatNumber(returnInvoice!.vatRefund)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 mt-1 border-t border-black text-[14px] font-extrabold">
                  <span>صافي المبلغ المسترد</span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(returnInvoice!.totalRefund)} {restaurant.currency}
                  </span>
                </div>
                <div className="flex justify-between pt-1">
                  <span>طريقة الرد:</span>
                  <span className="font-semibold">
                    {returnInvoice!.refundMethod === 'cash' ? 'نقدي من الدرج' : 'إرجاع للبطاقة'}
                  </span>
                </div>
                <div className="text-[10px] text-black/80 pt-1">
                  السبب: {returnInvoice!.reason}
                </div>
              </div>
            )}

            <div className="text-center text-[10px] text-black/75 space-y-1">
              <p className="font-semibold">
                {isReturn
                  ? 'تم قيد المرتجع وتحديث حساب الوردية.'
                  : 'شكراً لزيارتكم مطعم الرضوان — نسعد بخدمتكم دائماً'}
              </p>
              <InvoiceBarcode code={docNumber} />
            </div>
          </div>
        </div>

        <div className="no-print flex items-center justify-end gap-3 px-4 py-3 bg-white dark:bg-[#12151B] border-t border-zinc-200 dark:border-[#282D38]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={triggerReceiptPrint}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الإيصال</span>
          </button>
        </div>
      </div>
    </div>
  );
}
