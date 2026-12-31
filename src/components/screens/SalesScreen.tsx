import { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  Split,
  Printer,
  UtensilsCrossed,
  Flame,
  Sandwich,
  Salad,
  CupSoda,
  CakeSlice,
  Pizza,
  Coffee,
  Soup,
  ReceiptText,
  History,
  X,
} from 'lucide-react';
import {
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  type Category,
  type DiscountType,
  type InvoiceLine,
  type Item,
  type OrderType,
  type PaymentMethod,
  type RestaurantInfo,
  type SalesInvoice,
  type Shift,
} from '../../types/pos';
import { calcLineTotal, calculateInvoiceTotals } from '../../services/posMath';
import { formatCurrency, formatDateTime, formatNumber } from '../../utils/format';

interface SalesScreenProps {
  items: Item[];
  categories: Category[];
  restaurant: RestaurantInfo;
  activeShift: Shift | undefined;
  recentInvoices: SalesInvoice[];
  canDiscount: boolean;
  canVoidItem: boolean;
  onCompleteSale: (params: {
    orderType: OrderType;
    tableNumber?: string;
    customerName?: string;
    notes?: string;
    lines: InvoiceLine[];
    discountType: DiscountType;
    discountValue: number;
    vatEnabled: boolean;
    serviceEnabled: boolean;
    paymentMethod: PaymentMethod;
    cashPaidInput: number;
    cardPaidInput: number;
  }) =>
    | { invoice?: SalesInvoice; error?: string }
    | Promise<{ invoice?: SalesInvoice; error?: string }>;
  onPreviewInvoice: (invoice: SalesInvoice) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function CategoryFallbackIcon({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case 'Flame':
      return <Flame className={className} />;
    case 'Sandwich':
      return <Sandwich className={className} />;
    case 'Salad':
      return <Salad className={className} />;
    case 'CupSoda':
      return <CupSoda className={className} />;
    case 'CakeSlice':
      return <CakeSlice className={className} />;
    case 'Pizza':
      return <Pizza className={className} />;
    case 'Coffee':
      return <Coffee className={className} />;
    case 'Soup':
      return <Soup className={className} />;
    default:
      return <UtensilsCrossed className={className} />;
  }
}

export function SalesScreen({
  items,
  categories,
  restaurant,
  activeShift,
  recentInvoices,
  canDiscount,
  canVoidItem,
  onCompleteSale,
  onPreviewInvoice,
  onNotify,
}: SalesScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState('T-01');
  const [customerName, setCustomerName] = useState('');
  const [cart, setCart] = useState<InvoiceLine[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('fixed');
  const [discountInput, setDiscountInput] = useState('0');
  const [vatEnabled, setVatEnabled] = useState(true);
  const [serviceEnabled, setServiceEnabled] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashPaidInput, setCashPaidInput] = useState('');
  const [cardPaidInput, setCardPaidInput] = useState('');
  const [showRecent, setShowRecent] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const categoryById = useMemo(() => {
    const map: Record<string, Category> = {};
    for (const c of categories) map[c.id] = c;
    return map;
  }, [categories]);

  const availableItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((i) => {
      if (!i.active) return false;
      const catOk = activeCategory === 'all' || i.categoryId === activeCategory;
      const qOk =
        !q || i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [items, searchQuery, activeCategory]);

  const numericDiscount = parseFloat(discountInput) || 0;
  const numericCash = parseFloat(cashPaidInput) || 0;
  const numericCard = parseFloat(cardPaidInput) || 0;

  const totals = useMemo(
    () =>
      calculateInvoiceTotals({
        lines: cart,
        discountType,
        discountValue: canDiscount ? numericDiscount : 0,
        vatEnabled,
        vatRate: restaurant.vatRate,
        serviceEnabled,
        serviceRate: restaurant.serviceRate,
        paymentMethod,
        cashPaidInput:
          paymentMethod === 'cash' && cashPaidInput.trim() === ''
            ? 0
            : numericCash,
        cardPaidInput: numericCard,
      }),
    [
      cart,
      discountType,
      numericDiscount,
      canDiscount,
      vatEnabled,
      serviceEnabled,
      restaurant.vatRate,
      restaurant.serviceRate,
      paymentMethod,
      cashPaidInput,
      numericCash,
      numericCard,
    ]
  );

  const addItemToCart = (item: Item) => {
    setCart((prev) => {
      const existing = prev.find((l) => l.itemId === item.id);
      if (existing) {
        const nextQty = existing.quantity + 1;
        return prev.map((l) =>
          l.itemId === item.id
            ? { ...l, quantity: nextQty, lineTotal: calcLineTotal(l.unitPrice, nextQty) }
            : l
        );
      }
      return [
        ...prev,
        {
          itemId: item.id,
          code: item.code,
          name: item.name,
          unitPrice: item.price,
          quantity: 1,
          lineTotal: item.price,
        },
      ];
    });
  };

  const updateCartQty = (itemId: string, delta: number) => {
    setCart((prev) => {
      const next: InvoiceLine[] = [];
      for (const line of prev) {
        if (line.itemId !== itemId) {
          next.push(line);
          continue;
        }
        const q = line.quantity + delta;
        if (q <= 0) {
          if (!canVoidItem) {
            onNotify('error', 'ليس لديك صلاحية حذف أصناف من السلة.');
            next.push(line);
          }
          continue;
        }
        next.push({ ...line, quantity: q, lineTotal: calcLineTotal(line.unitPrice, q) });
      }
      return next;
    });
  };

  const removeLine = (itemId: string) => {
    if (!canVoidItem) {
      onNotify('error', 'ليس لديك صلاحية حذف أصناف من السلة.');
      return;
    }
    setCart((prev) => prev.filter((l) => l.itemId !== itemId));
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    const exact = items.find((i) => i.active && i.code.toLowerCase() === q);
    if (exact) {
      addItemToCart(exact);
      setSearchQuery('');
      return;
    }
    if (availableItems.length === 1) {
      addItemToCart(availableItems[0]);
      setSearchQuery('');
    }
  };

  const handleOrderTypeChange = (type: OrderType) => {
    setOrderType(type);
    setServiceEnabled(type === 'dine_in');
  };

  const clearCart = () => {
    setCart([]);
    setDiscountInput('0');
    setCashPaidInput('');
    setCardPaidInput('');
    setCustomerName('');
  };

  const handleCheckout = async () => {
    if (!activeShift) {
      onNotify('error', 'لا توجد وردية مفتوحة. افتح وردية من قسم التقارير > الوردية.');
      return;
    }
    if (cart.length === 0) {
      onNotify('error', 'السلة فارغة. أضف صنفاً أولاً.');
      return;
    }
    const effectiveCash =
      paymentMethod === 'cash' && cashPaidInput.trim() === ''
        ? totals.total
        : numericCash;
    const res = await onCompleteSale({
      orderType,
      tableNumber: orderType === 'dine_in' ? tableNumber : undefined,
      customerName: orderType !== 'dine_in' ? customerName : undefined,
      lines: cart,
      discountType,
      discountValue: canDiscount ? numericDiscount : 0,
      vatEnabled,
      serviceEnabled,
      paymentMethod,
      cashPaidInput: effectiveCash,
      cardPaidInput: numericCard,
    });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    if (res.invoice) {
      onNotify('success', `تم إصدار الفاتورة ${res.invoice.invoiceNumber} بنجاح.`);
      clearCart();
      onPreviewInvoice(res.invoice);
    }
  };

  const quickCashAmounts = useMemo(() => {
    const t = totals.total;
    if (t <= 0) return [50, 100, 200, 500];
    const r50 = Math.ceil(t / 50) * 50;
    const r100 = Math.ceil(t / 100) * 100;
    const set = new Set([Math.ceil(t), r50, r100, r100 + 100]);
    return Array.from(set).sort((a, b) => a - b).slice(0, 4);
  }, [totals.total]);

  return (
    <div className="space-y-4">
      {!activeShift && (
        <div className="rounded-lg p-3.5 bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-sm font-medium">
          تنبيه: لا توجد وردية عمل مفتوحة حالياً. يرجى فتح وردية جديدة من تبويب «التقارير ← الوردية» لبدء إصدار الفواتير.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Catalog Pane (Right side in RTL) */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Search & Recent recall */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="امسح الباركود أو ابحث بكود/اسم الصنف (اضغط Enter للإضافة السريعة)..."
                className="w-full h-11 pr-10 pl-4 rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowRecent((v) => !v)}
              className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-zinc-200 dark:border-[#282D38] bg-white/95 dark:bg-[#171A21]/95 text-sm font-semibold text-zinc-800 dark:text-zinc-100 hover:border-amber-600 transition-colors cursor-pointer whitespace-nowrap"
            >
              <History className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <span>آخر الفواتير</span>
            </button>
          </div>

          {showRecent && (
            <div className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#12151B]">
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  أحدث فواتير البيع (انقر للمعاينة أو إعادة الطباعة)
                </span>
                <button
                  type="button"
                  onClick={() => setShowRecent(false)}
                  className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="divide-y divide-zinc-200 dark:divide-[#282D38] max-h-56 overflow-y-auto">
                {recentInvoices.slice(0, 8).map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onPreviewInvoice(inv)}
                    className="w-full flex items-center justify-between gap-4 px-4 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-[#1E222B] transition-colors cursor-pointer text-right"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                        {inv.invoiceNumber}
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {ORDER_TYPE_LABELS[inv.orderType]} · {inv.cashierName} ·{' '}
                        {formatDateTime(inv.createdAt)}
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 shrink-0">
                      {formatCurrency(inv.total, restaurant.currency)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Category Filter Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                activeCategory === 'all'
                  ? 'bg-amber-700 dark:bg-amber-600 text-white border-transparent'
                  : 'bg-white/95 dark:bg-[#171A21]/95 border-zinc-200 dark:border-[#282D38] text-zinc-700 dark:text-zinc-300 hover:border-amber-600/60'
              }`}
            >
              جميع الأصناف
            </button>
            {categories
              .filter((cat) => cat.active !== false)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    activeCategory === cat.id
                      ? 'bg-amber-700 dark:bg-amber-600 text-white border-transparent'
                      : 'bg-white/95 dark:bg-[#171A21]/95 border-zinc-200 dark:border-[#282D38] text-zinc-700 dark:text-zinc-300 hover:border-amber-600/60'
                  }`}
                >
                  <CategoryFallbackIcon name={cat.iconName} className="w-3.5 h-3.5" />
                  <span>{cat.name}</span>
                </button>
              ))}
          </div>

          {/* Menu Items Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {availableItems.length === 0 ? (
              <div className="col-span-full py-16 text-center rounded-xl bg-white/90 dark:bg-[#171A21]/90 border border-zinc-200 dark:border-[#282D38] text-zinc-500 dark:text-zinc-400">
                لا توجد أصناف متاحة مطابقة للبحث.
              </div>
            ) : (
              availableItems.map((item) => {
                const cat = categoryById[item.categoryId];
                const inCart = cart.find((l) => l.itemId === item.id);
                const imgUrl = cat?.imageUrl && !failedImages[cat.id] ? cat.imageUrl : undefined;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addItemToCart(item)}
                    className={`group text-right rounded-xl overflow-hidden bg-white/95 dark:bg-[#171A21]/95 border transition-all cursor-pointer flex flex-col ${
                      inCart
                        ? 'border-amber-600 dark:border-amber-500 ring-1 ring-amber-600/30'
                        : 'border-zinc-200 dark:border-[#282D38] hover:border-amber-600/60 dark:hover:border-amber-500/60'
                    }`}
                  >
                    <div className="relative h-24 w-full bg-zinc-100 dark:bg-[#11141A] overflow-hidden shrink-0">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [cat!.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-200/70 to-zinc-100 dark:from-[#1E232E] dark:to-[#13161D] text-zinc-500 dark:text-zinc-400">
                          <CategoryFallbackIcon
                            name={cat?.iconName || 'UtensilsCrossed'}
                            className="w-7 h-7 opacity-70"
                          />
                        </div>
                      )}
                      {inCart && (
                        <div className="absolute top-2 left-2 w-6 h-6 rounded-md bg-amber-700 text-white text-xs font-mono font-bold tabular-nums flex items-center justify-center shadow">
                          {inCart.quantity}
                        </div>
                      )}
                    </div>

                    <div className="p-3 flex flex-col flex-1 justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          {item.code} · {cat?.name || 'صنف'}
                        </div>
                        <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-snug mt-0.5 line-clamp-2">
                          {item.name}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-sm font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {formatCurrency(item.price, restaurant.currency)}
                        </span>
                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 group-hover:text-amber-700 dark:group-hover:text-amber-400">
                          + إضافة
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Cart & Checkout Panel (Left side in RTL) */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] flex flex-col overflow-hidden lg:sticky lg:top-[84px]">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-[#282D38] bg-zinc-50 dark:bg-[#12151B] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ReceiptText className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                فاتورة البيع الحالية
              </h3>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                تفريغ السلة
              </button>
            )}
          </div>

          {/* Order type & table */}
          <div className="p-3.5 border-b border-zinc-200 dark:border-[#282D38] space-y-2.5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#11141A]">
              {(['dine_in', 'takeaway', 'delivery'] as OrderType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleOrderTypeChange(t)}
                  className={`py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    orderType === t
                      ? 'bg-white dark:bg-[#232833] text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {ORDER_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
            {orderType === 'dine_in' ? (
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                  رقم الطاولة
                </label>
                <input
                  type="text"
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  className="flex-1 h-8 px-2.5 rounded-md bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-600"
                />
              </div>
            ) : (
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="اسم العميل أو رقم الهاتف (اختياري)"
                className="w-full h-8 px-2.5 rounded-md bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-600"
              />
            )}
          </div>

          {/* Cart items table */}
          <div className="max-h-[260px] overflow-y-auto divide-y divide-zinc-200/80 dark:divide-[#282D38]">
            {cart.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-zinc-500 dark:text-zinc-400">
                اختر الأصناف من القائمة أو امسح الكود لإضافتها للفاتورة.
              </div>
            ) : (
              cart.map((line) => (
                <div key={line.itemId} className="px-3.5 py-2.5 flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                      {line.name}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {formatNumber(line.unitPrice)} × {line.quantity}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.itemId, -1)}
                      className="w-7 h-7 rounded-md border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      aria-label="إنقاص الكمية"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-7 text-center text-xs font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.itemId, 1)}
                      className="w-7 h-7 rounded-md border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      aria-label="زيادة الكمية"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="w-20 text-left font-mono text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-100 shrink-0">
                    {formatNumber(line.lineTotal)}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeLine(line.itemId)}
                    disabled={!canVoidItem}
                    className="p-1 text-zinc-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    aria-label="حذف الصنف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Discount & Taxes */}
          <div className="p-3.5 border-t border-zinc-200 dark:border-[#282D38] bg-zinc-50/70 dark:bg-[#12151B]/70 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 w-16 shrink-0">
                الخصم
              </span>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                disabled={!canDiscount}
                className="h-8 px-2 rounded-md bg-white dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-50"
              >
                <option value="fixed">مبلغ ({restaurant.currency})</option>
                <option value="percent">نسبة (%)</option>
              </select>
              <input
                type="number"
                min="0"
                step="1"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                disabled={!canDiscount}
                className="flex-1 h-8 px-2.5 rounded-md bg-white dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100 disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-between gap-4 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vatEnabled}
                  onChange={(e) => setVatEnabled(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-700"
                />
                <span>ضريبة ق.م ({restaurant.vatRate}%)</span>
              </label>
              <label className="inline-flex items-center gap-2 font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceEnabled}
                  onChange={(e) => setServiceEnabled(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-700"
                />
                <span>خدمة الصالة ({restaurant.serviceRate}%)</span>
              </label>
            </div>

            {/* Summary lines */}
            <div className="pt-2 border-t border-zinc-200 dark:border-[#282D38] space-y-1 text-xs">
              <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                <span>المجموع الفرعي</span>
                <span className="font-mono tabular-nums">{formatNumber(totals.subtotal)}</span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>الخصم</span>
                  <span className="font-mono tabular-nums">
                    -{formatNumber(totals.discountAmount)}
                  </span>
                </div>
              )}
              {serviceEnabled && (
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>الخدمة</span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(totals.serviceAmount)}
                  </span>
                </div>
              )}
              {vatEnabled && (
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>الضريبة</span>
                  <span className="font-mono tabular-nums">{formatNumber(totals.vatAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-zinc-300 dark:border-zinc-700 text-base font-extrabold text-zinc-900 dark:text-white">
                <span>الإجمالي النهائي</span>
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {formatCurrency(totals.total, restaurant.currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Payment method & checkout */}
          <div className="p-3.5 border-t border-zinc-200 dark:border-[#282D38] space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'cash', icon: Banknote },
                  { id: 'card', icon: CreditCard },
                  { id: 'split', icon: Split },
                ] as const
              ).map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(id);
                    if (id === 'split' && totals.total > 0 && !cashPaidInput && !cardPaidInput) {
                      const half = Math.round(totals.total / 2);
                      setCashPaidInput(String(half));
                      setCardPaidInput(String(Math.round((totals.total - half) * 100) / 100));
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    paymentMethod === id
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-amber-600 dark:border-amber-600 dark:text-white'
                      : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="whitespace-nowrap">{PAYMENT_METHOD_LABELS[id]}</span>
                </button>
              ))}
            </div>

            {paymentMethod === 'cash' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                    المدفوع نقداً
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cashPaidInput}
                    onChange={(e) => setCashPaidInput(e.target.value)}
                    placeholder={formatNumber(totals.total)}
                    className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {quickCashAmounts.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashPaidInput(String(amt))}
                      className="py-1 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-mono font-semibold tabular-nums text-zinc-700 dark:text-zinc-200 hover:border-amber-600 cursor-pointer"
                    >
                      {amt}
                    </button>
                  ))}
                </div>
                {cashPaidInput.trim() !== '' && (
                  <div className="flex justify-between text-xs font-bold px-1">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {totals.changeDue > 0 || numericCash >= totals.total
                        ? 'الباقي للعميل'
                        : 'المتبقي المطلوب'}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        numericCash >= totals.total
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatCurrency(
                        numericCash >= totals.total
                          ? totals.changeDue
                          : totals.remainingBalance,
                        restaurant.currency
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}

            {paymentMethod === 'split' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    نقدي
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cashPaidInput}
                    onChange={(e) => {
                      setCashPaidInput(e.target.value);
                      const c = parseFloat(e.target.value) || 0;
                      const rest = Math.max(0, Math.round((totals.total - c) * 100) / 100);
                      setCardPaidInput(String(rest));
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    بطاقة / محفظة
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cardPaidInput}
                    onChange={(e) => setCardPaidInput(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleCheckout}
              disabled={cart.length === 0 || !activeShift}
              className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>إصدار الفاتورة وطباعة الإيصال</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
