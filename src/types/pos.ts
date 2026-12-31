export type ThemeMode = 'light' | 'dark';

export type NavTab =
  | 'categories'
  | 'items'
  | 'sales'
  | 'returns'
  | 'reports'
  | 'cashiers'
  | 'permissions'
  | 'license';

export type ReportSubTab = 'cash' | 'shifts' | 'sales';

export type PaymentMethod = 'cash' | 'card' | 'split';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';

export type DiscountType = 'fixed' | 'percent';

export type CashierRole = 'admin' | 'supervisor' | 'cashier';

export type SearchInvoiceType = 'all' | 'sale' | 'return';

export type CashMovementType =
  | 'opening'
  | 'sale_cash'
  | 'return_cash'
  | 'cash_in'
  | 'cash_out'
  | 'closing';

export type PermissionKey =
  | 'tab_categories'
  | 'tab_items'
  | 'tab_sales'
  | 'tab_returns'
  | 'tab_reports'
  | 'report_cash'
  | 'report_shifts'
  | 'report_sales'
  | 'tab_cashiers'
  | 'tab_permissions'
  | 'action_backup'
  | 'action_discount'
  | 'action_void_item'
  | 'action_create_return'
  | 'action_manage_categories'
  | 'action_manage_items'
  | 'action_cash_adjust'
  | 'action_shift_control'
  | 'action_print_export';

export type PermissionMatrix = Record<PermissionKey, boolean>;

export interface Category {
  id: string;
  code: string;
  name: string;
  imageUrl?: string;
  iconName: string;
  active: boolean;
}

export interface Item {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  price: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLine {
  itemId: string;
  code: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface SalesInvoice {
  id: string;
  invoiceNumber: string;
  shiftId: string;
  cashierId: string;
  cashierName: string;
  orderType: OrderType;
  tableNumber?: string;
  customerName?: string;
  lines: InvoiceLine[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  vatEnabled: boolean;
  vatRate: number;
  vatAmount: number;
  serviceEnabled: boolean;
  serviceRate: number;
  serviceAmount: number;
  total: number;
  paymentMethod: PaymentMethod;
  cashPaid: number;
  cardPaid: number;
  changeDue: number;
  notes?: string;
  createdAt: string;
}

export interface ReturnLine {
  itemId: string;
  code: string;
  name: string;
  unitPrice: number;
  soldQuantity: number;
  quantity: number;
  lineTotal: number;
}

export interface ReturnInvoice {
  id: string;
  returnNumber: string;
  originalInvoiceId: string;
  originalInvoiceNumber: string;
  shiftId: string;
  cashierId: string;
  cashierName: string;
  lines: ReturnLine[];
  subtotal: number;
  discountRefund: number;
  vatRefund: number;
  serviceRefund: number;
  totalRefund: number;
  refundMethod: 'cash' | 'card';
  reason: string;
  createdAt: string;
}

export interface CashMovement {
  id: string;
  shiftId: string;
  type: CashMovementType;
  amount: number; // positive for inflow, negative for outflow
  referenceNumber?: string;
  description: string;
  cashierId: string;
  cashierName: string;
  createdAt: string;
}

export interface Shift {
  id: string;
  shiftNumber: string;
  cashierId: string;
  cashierName: string;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  expectedCash: number;
  countedCash?: number;
  variance?: number;
  totalSales: number;
  totalReturns: number;
  cashSales: number;
  cardSales: number;
  cashReturns: number;
  invoicesCount: number;
  returnsCount: number;
  notes?: string;
}

export interface Cashier {
  id: string;
  code: string;
  name: string;
  username: string;
  pin: string;
  role: CashierRole;
  assignedShift: string;
  active: boolean;
  customPermissions?: Partial<PermissionMatrix>;
  createdAt: string;
}

export interface RestaurantInfo {
  name: string;
  branchName: string;
  phone: string;
  address: string;
  taxNumber: string;
  vatRate: number;
  serviceRate: number;
  currency: string;
}

export interface ReportFilter {
  dateFrom: string;
  dateTo: string;
  cashierId: string;
  invoiceNumber: string;
  searchType: SearchInvoiceType;
}

export interface PosDatabase {
  schemaVersion: number;
  restaurant: RestaurantInfo;
  categories: Category[];
  items: Item[];
  cashiers: Cashier[];
  rolePermissions: Record<CashierRole, PermissionMatrix>;
  shifts: Shift[];
  invoices: SalesInvoice[];
  returns: ReturnInvoice[];
  cashMovements: CashMovement[];
  activeCashierId: string;
  lastBackupAt: string | null;
}

export interface BackupSnapshot {
  appName: string;
  schemaVersion: number;
  exportedAt: string;
  data: PosDatabase;
}

export const PERMISSION_GROUPS: {
  id: string;
  label: string;
  items: { key: PermissionKey; label: string; description: string }[];
}[] = [
  {
    id: 'screens',
    label: 'الوصول إلى الشاشات الرئيسية',
    items: [
      { key: 'tab_categories', label: 'تسجيل التصنيفات', description: 'عرض وإدارة تصنيفات المنيو' },
      { key: 'tab_items', label: 'تسجيل صنف', description: 'عرض شاشة أصناف المنيو' },
      { key: 'tab_sales', label: 'فاتورة بيع', description: 'إجراء عمليات البيع وإصدار الفواتير' },
      { key: 'tab_returns', label: 'فاتورة مرتجع', description: 'عرض شاشة مرتجعات المبيعات' },
      { key: 'tab_reports', label: 'التقارير', description: 'الدخول إلى قسم التقارير' },
      { key: 'tab_cashiers', label: 'تسجيل كاشير', description: 'إدارة حسابات الكاشيرين' },
      { key: 'tab_permissions', label: 'تحديد الصلاحيات', description: 'تعديل مصفوفة الصلاحيات للأدوار' },
    ],
  },
  {
    id: 'reports',
    label: 'التقارير الفرعية',
    items: [
      { key: 'report_cash', label: 'تقرير النقدية', description: 'متابعة حركة الدرج والرصيد النقدي' },
      { key: 'report_shifts', label: 'تقرير الوردية', description: 'استعراض الورديات والفروقات' },
      { key: 'report_sales', label: 'تقرير المبيعات', description: 'تحليل صافي الإيرادات والفواتير' },
    ],
  },
  {
    id: 'actions',
    label: 'الصلاحيات التشغيلية الحساسة',
    items: [
      { key: 'action_manage_categories', label: 'إضافة وتعديل وحذف التصنيفات', description: 'التحكم الكامل بتصنيفات القائمة' },
      { key: 'action_manage_items', label: 'إضافة وتعديل وحذف الأصناف', description: 'التحكم الكامل ببيانات المنيو' },
      { key: 'action_discount', label: 'تطبيق خصم على الفاتورة', description: 'منح خصم مبلغ ثابت أو نسبة مئوية' },
      { key: 'action_void_item', label: 'حذف صنف من السلة', description: 'إزالة أصناف أثناء تجهيز الفاتورة' },
      { key: 'action_create_return', label: 'تنفيذ مرتجع فاتورة', description: 'اعتماد المرتجعات الجزئية أو الكلية' },
      { key: 'action_cash_adjust', label: 'توريد وسحب نقدي يدوي', description: 'تسجيل حركات الدرج خارج البيع' },
      { key: 'action_shift_control', label: 'فتح وإغلاق الوردية', description: 'جرد الصندوق وإغلاق الشيفت' },
      { key: 'action_backup', label: 'النسخ الاحتياطي والاستعادة', description: 'تصدير واستيراد نسخة بيانات النظام' },
      { key: 'action_print_export', label: 'الطباعة وتصدير PDF / CSV', description: 'طباعة التقارير والجداول وتصديرها' },
    ],
  },
];

export const ROLE_LABELS: Record<CashierRole, string> = {
  admin: 'مدير النظام',
  supervisor: 'مشرف وردية',
  cashier: 'كاشير',
};

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  dine_in: 'صالة',
  takeaway: 'تيك أواي',
  delivery: 'دليفري',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'نقدي',
  card: 'بطاقة / محفظة',
  split: 'دفع مقسم',
};

export const CASH_MOVEMENT_LABELS: Record<CashMovementType, string> = {
  opening: 'رصيد افتتاحي',
  sale_cash: 'مبيعات نقدية',
  return_cash: 'مرتجع نقدي',
  cash_in: 'توريد نقدي',
  cash_out: 'سحب / مصروف',
  closing: 'إغلاق وردية',
};
