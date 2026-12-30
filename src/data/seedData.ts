import type {
  CashierRole,
  PermissionMatrix,
  PosDatabase,
} from '../types/pos';
import { calculateInvoiceTotals, calculateReturnTotals } from '../services/posMath';

// Timestamped generated images saved during Phase 1
export const BACKDROP_DARK_URL = '/src/assets/images/restaurant_backdrop_dark_1798600478408.jpg';
export const BACKDROP_LIGHT_URL = '/src/assets/images/restaurant_backdrop_light_1798600478030.jpg';

export const IMG_GRILLS = '/src/assets/images/cat_grills_1798600479795.jpg';
export const IMG_SHAWARMA = '/src/assets/images/cat_shawarma_1798600480487.jpg';
export const IMG_APPETIZERS = '/src/assets/images/cat_appetizers_1798600479957.jpg';
export const IMG_DRINKS = '/src/assets/images/cat_drinks_1798600480479.jpg';

export const CATEGORY_IMAGE_PRESETS = [
  { id: 'none', label: 'بدون صورة (أيقونة فقط)', url: '' },
  { id: 'grills', label: 'مشويات على الفحم', url: IMG_GRILLS },
  { id: 'shawarma', label: 'شاورما وساندوتشات', url: IMG_SHAWARMA },
  { id: 'appetizers', label: 'مقبلات وسلطات', url: IMG_APPETIZERS },
  { id: 'drinks', label: 'مشروبات وعصائر', url: IMG_DRINKS },
];

export function buildDefaultRolePermissions(): Record<CashierRole, PermissionMatrix> {
  return {
    admin: {
      tab_categories: true,
      tab_items: true,
      tab_sales: true,
      tab_returns: true,
      tab_reports: true,
      report_cash: true,
      report_shifts: true,
      report_sales: true,
      tab_cashiers: true,
      tab_permissions: true,
      action_backup: true,
      action_discount: true,
      action_void_item: true,
      action_create_return: true,
      action_manage_categories: true,
      action_manage_items: true,
      action_cash_adjust: true,
      action_shift_control: true,
      action_print_export: true,
    },
    supervisor: {
      tab_categories: true,
      tab_items: true,
      tab_sales: true,
      tab_returns: true,
      tab_reports: true,
      report_cash: true,
      report_shifts: true,
      report_sales: true,
      tab_cashiers: false,
      tab_permissions: false,
      action_backup: true,
      action_discount: true,
      action_void_item: true,
      action_create_return: true,
      action_manage_categories: true,
      action_manage_items: true,
      action_cash_adjust: true,
      action_shift_control: true,
      action_print_export: true,
    },
    cashier: {
      tab_categories: false,
      tab_items: false,
      tab_sales: true,
      tab_returns: true,
      tab_reports: true,
      report_cash: true,
      report_shifts: false,
      report_sales: false,
      tab_cashiers: false,
      tab_permissions: false,
      action_backup: false,
      action_discount: false,
      action_void_item: true,
      action_create_return: false,
      action_manage_categories: false,
      action_manage_items: false,
      action_cash_adjust: false,
      action_shift_control: false,
      action_print_export: true,
    },
  };
}

function isoHoursAgo(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 3600 * 1000).toISOString();
}

export function createSeedDatabase(): PosDatabase {
  const categories = [
    { id: 'cat-grills', code: 'CAT-01', name: 'مشويات على الفحم', imageUrl: IMG_GRILLS, iconName: 'Flame', active: true },
    { id: 'cat-shawarma', code: 'CAT-02', name: 'شاورما وساندوتشات', imageUrl: IMG_SHAWARMA, iconName: 'Sandwich', active: true },
    { id: 'cat-appetizers', code: 'CAT-03', name: 'مقبلات وسلطات', imageUrl: IMG_APPETIZERS, iconName: 'Salad', active: true },
    { id: 'cat-drinks', code: 'CAT-04', name: 'مشروبات وعصائر', imageUrl: IMG_DRINKS, iconName: 'CupSoda', active: true },
    { id: 'cat-meals', code: 'CAT-05', name: 'وجبات عائلية', iconName: 'UtensilsCrossed', active: true },
    { id: 'cat-desserts', code: 'CAT-06', name: 'حلويات شرقية', iconName: 'CakeSlice', active: true },
  ];

  const items = [
    { id: 'itm-1', code: '1001', name: 'مشويات مشكلة الرضوان', categoryId: 'cat-grills', price: 285, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-2', code: '1002', name: 'كباب لحم ضاني مشوي', categoryId: 'cat-grills', price: 260, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-3', code: '1003', name: 'شيش طاووق على الفحم', categoryId: 'cat-grills', price: 195, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-4', code: '1004', name: 'كفتة حاتي بلدي', categoryId: 'cat-grills', price: 210, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-5', code: '1005', name: 'نصف دجاجة مشوية مع أرز', categoryId: 'cat-grills', price: 165, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-6', code: '1006', name: 'ريش ضاني متبلة', categoryId: 'cat-grills', price: 340, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },

    { id: 'itm-7', code: '2001', name: 'طبق شاورما دجاج عربي', categoryId: 'cat-shawarma', price: 135, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-8', code: '2002', name: 'طبق شاورما لحم عربي', categoryId: 'cat-shawarma', price: 155, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-9', code: '2003', name: 'ساندوتش شاورما دجاج كبير', categoryId: 'cat-shawarma', price: 75, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-10', code: '2004', name: 'ساندوتش شاورما لحم كبير', categoryId: 'cat-shawarma', price: 90, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-11', code: '2005', name: 'ماريا شاورما دجاج بالجبن', categoryId: 'cat-shawarma', price: 120, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },

    { id: 'itm-12', code: '3001', name: 'حمص بالطحينة وزيت الزيتون', categoryId: 'cat-appetizers', price: 45, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-13', code: '3002', name: 'متبل باذنجان مشوي', categoryId: 'cat-appetizers', price: 48, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-14', code: '3003', name: 'تبولة شامية طازجة', categoryId: 'cat-appetizers', price: 52, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-15', code: '3004', name: 'بطاطس مقلية مقرمشة', categoryId: 'cat-appetizers', price: 40, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-16', code: '3005', name: 'فتوش بدبس الرمان', categoryId: 'cat-appetizers', price: 55, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },

    { id: 'itm-17', code: '4001', name: 'ليمون بالنعناع مثلج', categoryId: 'cat-drinks', price: 38, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-18', code: '4002', name: 'كركديه بارد فاخر', categoryId: 'cat-drinks', price: 32, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-19', code: '4003', name: 'عصير مانجو طبيعي', categoryId: 'cat-drinks', price: 48, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-20', code: '4004', name: 'مياه معدنية كبيرة', categoryId: 'cat-drinks', price: 15, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-21', code: '4005', name: 'بيبسي / مشروب غازي', categoryId: 'cat-drinks', price: 22, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },

    { id: 'itm-22', code: '5001', name: 'صينية الرضوان العائلية (4 أفراد)', categoryId: 'cat-meals', price: 790, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-23', code: '5002', name: 'بوكس الشاورما العائلي', categoryId: 'cat-meals', price: 460, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },

    { id: 'itm-24', code: '6001', name: 'كنافة بالقشطة الساخنة', categoryId: 'cat-desserts', price: 75, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
    { id: 'itm-25', code: '6002', name: 'أم علي بالمكسرات', categoryId: 'cat-desserts', price: 65, active: true, createdAt: isoHoursAgo(720), updatedAt: isoHoursAgo(48) },
  ];

  const cashiers = [
    {
      id: 'csh-1',
      code: 'C01',
      name: 'أحمد رضوان',
      username: 'ahmed.r',
      pin: '1234',
      role: 'admin' as CashierRole,
      assignedShift: 'الكل',
      active: true,
      createdAt: isoHoursAgo(720),
    },
    {
      id: 'csh-2',
      code: 'C02',
      name: 'محمد السيد',
      username: 'm.elsayed',
      pin: '2222',
      role: 'supervisor' as CashierRole,
      assignedShift: 'صباحية',
      active: true,
      createdAt: isoHoursAgo(600),
    },
    {
      id: 'csh-3',
      code: 'C03',
      name: 'يوسف حسن',
      username: 'youssef.h',
      pin: '3333',
      role: 'cashier' as CashierRole,
      assignedShift: 'مسائية',
      active: true,
      createdAt: isoHoursAgo(480),
    },
    {
      id: 'csh-4',
      code: 'C04',
      name: 'كريم محمود',
      username: 'karim.m',
      pin: '4444',
      role: 'cashier' as CashierRole,
      assignedShift: 'مسائية',
      active: false,
      createdAt: isoHoursAgo(420),
    },
  ];

  const buildInv = (
    id: string,
    invoiceNumber: string,
    shiftId: string,
    cashierId: string,
    cashierName: string,
    hoursAgo: number,
    orderType: 'dine_in' | 'takeaway' | 'delivery',
    tableNumber: string | undefined,
    itemSpecs: { code: string; qty: number }[],
    paymentMethod: 'cash' | 'card' | 'split',
    opts?: {
      discountType?: 'fixed' | 'percent';
      discountValue?: number;
      vatEnabled?: boolean;
      serviceEnabled?: boolean;
      cashSplit?: number;
      customerName?: string;
    }
  ) => {
    const lines = itemSpecs.map((spec) => {
      const item = items.find((i) => i.code === spec.code)!;
      return {
        itemId: item.id,
        code: item.code,
        name: item.name,
        unitPrice: item.price,
        quantity: spec.qty,
        lineTotal: item.price * spec.qty,
      };
    });
    const discountType = opts?.discountType ?? 'fixed';
    const discountValue = opts?.discountValue ?? 0;
    const vatEnabled = opts?.vatEnabled ?? true;
    const serviceEnabled = opts?.serviceEnabled ?? (orderType === 'dine_in');
    const pre = calculateInvoiceTotals({
      lines,
      discountType,
      discountValue,
      vatEnabled,
      vatRate: 14,
      serviceEnabled,
      serviceRate: 12,
      paymentMethod,
      cashPaidInput: 0,
      cardPaidInput: 0,
    });

    let cashPaid = 0;
    let cardPaid = 0;
    let changeDue = 0;
    if (paymentMethod === 'cash') {
      cashPaid = Math.ceil(pre.total / 50) * 50;
      if (cashPaid < pre.total) cashPaid = pre.total;
      changeDue = Math.round((cashPaid - pre.total) * 100) / 100;
    } else if (paymentMethod === 'card') {
      cardPaid = pre.total;
    } else {
      cashPaid = opts?.cashSplit ?? Math.round(pre.total * 0.5);
      cardPaid = Math.round((pre.total - cashPaid) * 100) / 100;
    }

    return {
      id,
      invoiceNumber,
      shiftId,
      cashierId,
      cashierName,
      orderType,
      tableNumber,
      customerName: opts?.customerName,
      lines,
      subtotal: pre.subtotal,
      discountType,
      discountValue,
      discountAmount: pre.discountAmount,
      vatEnabled,
      vatRate: 14,
      vatAmount: pre.vatAmount,
      serviceEnabled,
      serviceRate: 12,
      serviceAmount: pre.serviceAmount,
      total: pre.total,
      paymentMethod,
      cashPaid,
      cardPaid,
      changeDue,
      createdAt: isoHoursAgo(hoursAgo),
    };
  };

  // Closed Shift 1 (yesterday)
  const inv1 = buildInv('inv-1', 'INV-1001', 'shf-1', 'csh-2', 'محمد السيد', 28, 'dine_in', 'T-02', [{ code: '1001', qty: 1 }, { code: '3001', qty: 1 }, { code: '4001', qty: 2 }], 'cash');
  const inv2 = buildInv('inv-2', 'INV-1002', 'shf-1', 'csh-2', 'محمد السيد', 27, 'takeaway', undefined, [{ code: '2001', qty: 2 }, { code: '3004', qty: 1 }, { code: '4005', qty: 2 }], 'card');
  const inv3 = buildInv('inv-3', 'INV-1003', 'shf-1', 'csh-2', 'محمد السيد', 26, 'dine_in', 'T-05', [{ code: '5001', qty: 1 }, { code: '4002', qty: 3 }], 'split', { cashSplit: 500, discountType: 'percent', discountValue: 5 });
  const inv4 = buildInv('inv-4', 'INV-1004', 'shf-1', 'csh-2', 'محمد السيد', 25, 'delivery', undefined, [{ code: '2002', qty: 2 }, { code: '6001', qty: 1 }], 'cash', { customerName: 'عميل توصيل - المعادي' });

  // Open Current Shift 2 (today)
  const inv5 = buildInv('inv-5', 'INV-1005', 'shf-2', 'csh-1', 'أحمد رضوان', 4.5, 'dine_in', 'T-01', [{ code: '1002', qty: 2 }, { code: '3002', qty: 1 }, { code: '3003', qty: 1 }, { code: '4001', qty: 2 }], 'cash');
  const inv6 = buildInv('inv-6', 'INV-1006', 'shf-2', 'csh-1', 'أحمد رضوان', 3.6, 'takeaway', undefined, [{ code: '2003', qty: 3 }, { code: '2004', qty: 2 }, { code: '3004', qty: 2 }], 'card');
  const inv7 = buildInv('inv-7', 'INV-1007', 'shf-2', 'csh-3', 'يوسف حسن', 2.8, 'dine_in', 'T-04', [{ code: '1006', qty: 1 }, { code: '1004', qty: 1 }, { code: '3001', qty: 1 }, { code: '4003', qty: 2 }], 'split', { cashSplit: 300 });
  const inv8 = buildInv('inv-8', 'INV-1008', 'shf-2', 'csh-3', 'يوسف حسن', 1.9, 'delivery', undefined, [{ code: '5002', qty: 1 }, { code: '4005', qty: 4 }], 'cash', { customerName: 'أستاذ طارق - مدينة نصر' });
  const inv9 = buildInv('inv-9', 'INV-1009', 'shf-2', 'csh-1', 'أحمد رضوان', 1.2, 'dine_in', 'T-03', [{ code: '1003', qty: 2 }, { code: '3005', qty: 1 }, { code: '6002', qty: 2 }], 'card', { discountType: 'fixed', discountValue: 40 });
  const inv10 = buildInv('inv-10', 'INV-1010', 'shf-2', 'csh-1', 'أحمد رضوان', 0.4, 'takeaway', undefined, [{ code: '2005', qty: 2 }, { code: '4002', qty: 2 }], 'cash');

  const invoices = [inv1, inv2, inv3, inv4, inv5, inv6, inv7, inv8, inv9, inv10];

  // Return 1 linked to inv-4 (yesterday closed shift)
  const ret1Lines = [
    {
      itemId: 'itm-24',
      code: '6001',
      name: 'كنافة بالقشطة الساخنة',
      unitPrice: 75,
      soldQuantity: 1,
      quantity: 1,
      lineTotal: 75,
    },
  ];
  const ret1Calc = calculateReturnTotals(inv4, ret1Lines);
  const ret1 = {
    id: 'ret-1',
    returnNumber: 'RET-1001',
    originalInvoiceId: inv4.id,
    originalInvoiceNumber: inv4.invoiceNumber,
    shiftId: 'shf-1',
    cashierId: 'csh-2',
    cashierName: 'محمد السيد',
    lines: ret1Lines,
    subtotal: ret1Calc.subtotal,
    discountRefund: ret1Calc.discountRefund,
    vatRefund: ret1Calc.vatRefund,
    serviceRefund: ret1Calc.serviceRefund,
    totalRefund: ret1Calc.totalRefund,
    refundMethod: 'cash' as const,
    reason: 'إلغاء صنف حلويات بناءً على رغبة العميل',
    createdAt: isoHoursAgo(24.5),
  };

  // Return 2 linked to inv-6 (today open shift)
  const ret2Lines = [
    {
      itemId: 'itm-9',
      code: '2003',
      name: 'ساندوتش شاورما دجاج كبير',
      unitPrice: 75,
      soldQuantity: 3,
      quantity: 1,
      lineTotal: 75,
    },
  ];
  const ret2Calc = calculateReturnTotals(inv6, ret2Lines);
  const ret2 = {
    id: 'ret-2',
    returnNumber: 'RET-1002',
    originalInvoiceId: inv6.id,
    originalInvoiceNumber: inv6.invoiceNumber,
    shiftId: 'shf-2',
    cashierId: 'csh-1',
    cashierName: 'أحمد رضوان',
    lines: ret2Lines,
    subtotal: ret2Calc.subtotal,
    discountRefund: ret2Calc.discountRefund,
    vatRefund: ret2Calc.vatRefund,
    serviceRefund: ret2Calc.serviceRefund,
    totalRefund: ret2Calc.totalRefund,
    refundMethod: 'cash' as const,
    reason: 'تعديل طلب تيك أواي قبل التحضير',
    createdAt: isoHoursAgo(3.1),
  };

  const returns = [ret1, ret2];

  const sumShiftInvoices = (shiftId: string) =>
    invoices.filter((i) => i.shiftId === shiftId);
  const sumShiftReturns = (shiftId: string) =>
    returns.filter((r) => r.shiftId === shiftId);

  const s1Invs = sumShiftInvoices('shf-1');
  const s1Rets = sumShiftReturns('shf-1');
  const s1CashSales = s1Invs.reduce((s, i) => s + (i.paymentMethod === 'cash' ? i.total : i.paymentMethod === 'split' ? i.cashPaid : 0), 0);
  const s1CardSales = s1Invs.reduce((s, i) => s + (i.paymentMethod === 'card' ? i.total : i.paymentMethod === 'split' ? i.cardPaid : 0), 0);
  const s1CashReturns = s1Rets.filter((r) => r.refundMethod === 'cash').reduce((s, r) => s + r.totalRefund, 0);
  const s1Expected = Math.round((1500 + s1CashSales - s1CashReturns - 120) * 100) / 100;

  const s2Invs = sumShiftInvoices('shf-2');
  const s2Rets = sumShiftReturns('shf-2');
  const s2CashSales = s2Invs.reduce((s, i) => s + (i.paymentMethod === 'cash' ? i.total : i.paymentMethod === 'split' ? i.cashPaid : 0), 0);
  const s2CardSales = s2Invs.reduce((s, i) => s + (i.paymentMethod === 'card' ? i.total : i.paymentMethod === 'split' ? i.cardPaid : 0), 0);
  const s2CashReturns = s2Rets.filter((r) => r.refundMethod === 'cash').reduce((s, r) => s + r.totalRefund, 0);
  const s2Expected = Math.round((2000 + s2CashSales - s2CashReturns) * 100) / 100;

  const shifts = [
    {
      id: 'shf-1',
      shiftNumber: 'SHF-2026-014',
      cashierId: 'csh-2',
      cashierName: 'محمد السيد',
      status: 'closed' as const,
      openedAt: isoHoursAgo(30),
      closedAt: isoHoursAgo(22),
      openingFloat: 1500,
      expectedCash: s1Expected,
      countedCash: Math.round((s1Expected - 15) * 100) / 100,
      variance: -15,
      totalSales: Math.round(s1Invs.reduce((s, i) => s + i.total, 0) * 100) / 100,
      totalReturns: Math.round(s1Rets.reduce((s, r) => s + r.totalRefund, 0) * 100) / 100,
      cashSales: Math.round(s1CashSales * 100) / 100,
      cardSales: Math.round(s1CardSales * 100) / 100,
      cashReturns: Math.round(s1CashReturns * 100) / 100,
      invoicesCount: s1Invs.length,
      returnsCount: s1Rets.length,
      notes: 'فرق جرد بسيط وتمت التسوية',
    },
    {
      id: 'shf-2',
      shiftNumber: 'SHF-2026-015',
      cashierId: 'csh-1',
      cashierName: 'أحمد رضوان',
      status: 'open' as const,
      openedAt: isoHoursAgo(5),
      openingFloat: 2000,
      expectedCash: s2Expected,
      totalSales: Math.round(s2Invs.reduce((s, i) => s + i.total, 0) * 100) / 100,
      totalReturns: Math.round(s2Rets.reduce((s, r) => s + r.totalRefund, 0) * 100) / 100,
      cashSales: Math.round(s2CashSales * 100) / 100,
      cardSales: Math.round(s2CardSales * 100) / 100,
      cashReturns: Math.round(s2CashReturns * 100) / 100,
      invoicesCount: s2Invs.length,
      returnsCount: s2Rets.length,
      notes: 'وردية العمل الحالية',
    },
  ];

  const cashMovements = [
    { id: 'mv-1', shiftId: 'shf-1', type: 'opening' as const, amount: 1500, referenceNumber: 'SHF-2026-014', description: 'رصيد عهدة افتتاحية', cashierId: 'csh-2', cashierName: 'محمد السيد', createdAt: isoHoursAgo(30) },
    { id: 'mv-2', shiftId: 'shf-1', type: 'sale_cash' as const, amount: inv1.total, referenceNumber: inv1.invoiceNumber, description: 'تحصيل فاتورة بيع نقدي', cashierId: inv1.cashierId, cashierName: inv1.cashierName, createdAt: inv1.createdAt },
    { id: 'mv-3', shiftId: 'shf-1', type: 'sale_cash' as const, amount: inv3.cashPaid, referenceNumber: inv3.invoiceNumber, description: 'جزء نقدي من دفع مقسم', cashierId: inv3.cashierId, cashierName: inv3.cashierName, createdAt: inv3.createdAt },
    { id: 'mv-4', shiftId: 'shf-1', type: 'sale_cash' as const, amount: inv4.total, referenceNumber: inv4.invoiceNumber, description: 'تحصيل فاتورة توصيل نقدي', cashierId: inv4.cashierId, cashierName: inv4.cashierName, createdAt: inv4.createdAt },
    { id: 'mv-5', shiftId: 'shf-1', type: 'cash_out' as const, amount: -120, referenceNumber: 'EXP-201', description: 'شراء ثلج وخضار طازجة عاجلة', cashierId: 'csh-2', cashierName: 'محمد السيد', createdAt: isoHoursAgo(24.8) },
    { id: 'mv-6', shiftId: 'shf-1', type: 'return_cash' as const, amount: -ret1.totalRefund, referenceNumber: ret1.returnNumber, description: `مرتجع نقدي للفاتورة ${ret1.originalInvoiceNumber}`, cashierId: ret1.cashierId, cashierName: ret1.cashierName, createdAt: ret1.createdAt },

    { id: 'mv-7', shiftId: 'shf-2', type: 'opening' as const, amount: 2000, referenceNumber: 'SHF-2026-015', description: 'رصيد عهدة افتتاحية للوردية الحالية', cashierId: 'csh-1', cashierName: 'أحمد رضوان', createdAt: isoHoursAgo(5) },
    { id: 'mv-8', shiftId: 'shf-2', type: 'sale_cash' as const, amount: inv5.total, referenceNumber: inv5.invoiceNumber, description: 'تحصيل فاتورة بيع نقدي', cashierId: inv5.cashierId, cashierName: inv5.cashierName, createdAt: inv5.createdAt },
    { id: 'mv-9', shiftId: 'shf-2', type: 'return_cash' as const, amount: -ret2.totalRefund, referenceNumber: ret2.returnNumber, description: `مرتجع نقدي للفاتورة ${ret2.originalInvoiceNumber}`, cashierId: ret2.cashierId, cashierName: ret2.cashierName, createdAt: ret2.createdAt },
    { id: 'mv-10', shiftId: 'shf-2', type: 'sale_cash' as const, amount: inv7.cashPaid, referenceNumber: inv7.invoiceNumber, description: 'جزء نقدي من دفع مقسم', cashierId: inv7.cashierId, cashierName: inv7.cashierName, createdAt: inv7.createdAt },
    { id: 'mv-11', shiftId: 'shf-2', type: 'sale_cash' as const, amount: inv8.total, referenceNumber: inv8.invoiceNumber, description: 'تحصيل فاتورة توصيل نقدي', cashierId: inv8.cashierId, cashierName: inv8.cashierName, createdAt: inv8.createdAt },
    { id: 'mv-12', shiftId: 'shf-2', type: 'sale_cash' as const, amount: inv10.total, referenceNumber: inv10.invoiceNumber, description: 'تحصيل فاتورة بيع نقدي', cashierId: inv10.cashierId, cashierName: inv10.cashierName, createdAt: inv10.createdAt },
  ];

  return {
    schemaVersion: 1,
    restaurant: {
      name: 'مطعم الرضوان للمشويات والمأكولات',
      branchName: 'الفرع الرئيسي - وسط البلد',
      phone: '0100-482-9910',
      address: 'شارع النيل، عمارة 14، الدور الأرضي',
      taxNumber: '482-910-337',
      vatRate: 14,
      serviceRate: 12,
      currency: 'ج.م',
    },
    categories,
    items,
    cashiers,
    rolePermissions: buildDefaultRolePermissions(),
    shifts,
    invoices,
    returns,
    cashMovements,
    activeCashierId: 'csh-1',
    lastBackupAt: isoHoursAgo(6),
  };
}
