import type {
  BackupSnapshot,
  Cashier,
  CashierRole,
  CashMovement,
  Category,
  DiscountType,
  InvoiceLine,
  Item,
  OrderType,
  PaymentMethod,
  PermissionKey,
  PermissionMatrix,
  PosDatabase,
  ReturnInvoice,
  ReturnLine,
  SalesInvoice,
  Shift,
  ThemeMode,
} from '../types/pos';
import { buildDefaultRolePermissions, createSeedDatabase } from '../data/seedData';
import {
  calculateInvoiceTotals,
  calculateReturnTotals,
  calculateShiftVariance,
  roundMoney,
} from './posMath';

const STORAGE_KEY = 'alradwan_pos_db_v1';
const THEME_KEY = 'alradwan_pos_theme_v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function nextSequentialNumber(prefix: string, existingNumbers: string[]): string {
  let max = 1000;
  for (const num of existingNumbers) {
    const match = num.match(/(\d+)$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (parsed > max) max = parsed;
    }
  }
  return `${prefix}-${max + 1}`;
}

/**
 * Modular POS Service Layer.
 * Backed by localStorage for immediate offline use, with clear repository boundaries
 * so methods can be wired directly to Supabase / SQL / REST APIs later without rewriting UI.
 */
class PosService {
  loadDatabase(): PosDatabase {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createSeedDatabase();
        this.saveDatabase(seed);
        return seed;
      }
      const parsed = JSON.parse(raw) as PosDatabase;
      if (!parsed || !Array.isArray(parsed.items) || !Array.isArray(parsed.cashiers)) {
        const seed = createSeedDatabase();
        this.saveDatabase(seed);
        return seed;
      }
      // Graceful migration for existing localStorage data missing category codes/active or new permission keys
      let migrated = false;
      const defaults = buildDefaultRolePermissions();
      const nextCategories = (parsed.categories || []).map((cat, idx) => {
        if (!cat.code || typeof cat.active !== 'boolean') {
          migrated = true;
          return {
            ...cat,
            code: cat.code || `CAT-${String(idx + 1).padStart(2, '0')}`,
            active: typeof cat.active === 'boolean' ? cat.active : true,
          };
        }
        return cat;
      });
      const nextRolePermissions: Record<CashierRole, PermissionMatrix> = {
        admin: { ...defaults.admin, ...(parsed.rolePermissions?.admin || {}) },
        supervisor: { ...defaults.supervisor, ...(parsed.rolePermissions?.supervisor || {}) },
        cashier: { ...defaults.cashier, ...(parsed.rolePermissions?.cashier || {}) },
      };
      const dbWithMigrations: PosDatabase = {
        ...parsed,
        categories: nextCategories,
        rolePermissions: nextRolePermissions,
      };
      if (migrated) {
        this.saveDatabase(dbWithMigrations);
      }
      return dbWithMigrations;
    } catch {
      const seed = createSeedDatabase();
      this.saveDatabase(seed);
      return seed;
    }
  }

  saveDatabase(db: PosDatabase): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  resetToSeed(): PosDatabase {
    const seed = createSeedDatabase();
    this.saveDatabase(seed);
    return seed;
  }

  getTheme(): ThemeMode {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === 'light' ? 'light' : 'dark';
  }

  setTheme(theme: ThemeMode): void {
    localStorage.setItem(THEME_KEY, theme);
  }

  // ---------- Permissions Helper ----------
  resolvePermissions(db: PosDatabase, cashier: Cashier | undefined): PermissionMatrix {
    if (!cashier) return db.rolePermissions.cashier;
    const base = { ...db.rolePermissions[cashier.role] };
    if (cashier.customPermissions) {
      for (const [k, v] of Object.entries(cashier.customPermissions)) {
        if (typeof v === 'boolean') {
          base[k as PermissionKey] = v;
        }
      }
    }
    return base;
  }

  // ---------- Auto Code Generators ----------
  getNextCategoryCode(db: PosDatabase): string {
    let max = 0;
    for (const c of db.categories) {
      const match = (c.code || '').match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > max) max = n;
      }
    }
    return `CAT-${String(max + 1).padStart(2, '0')}`;
  }

  getNextItemCode(db: PosDatabase): string {
    let max = 1000;
    for (const i of db.items) {
      const match = (i.code || '').match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > max) max = n;
      }
    }
    return String(max + 1);
  }

  getNextCashierCode(db: PosDatabase): string {
    let max = 0;
    for (const c of db.cashiers) {
      const match = (c.code || '').match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > max) max = n;
      }
    }
    return `C${String(max + 1).padStart(2, '0')}`;
  }

  // ---------- Authentication ----------
  authenticateCashier(
    db: PosDatabase,
    identifier: string,
    pin: string
  ): { cashier?: Cashier; error?: string } {
    const cleanId = identifier.trim().toLowerCase();
    const cleanPin = pin.trim();
    if (!cleanId) return { error: 'يرجى اختيار الحساب أو إدخال اسم المستخدم / الكود.' };
    if (!cleanPin) return { error: 'يرجى إدخال رمز الدخول (PIN).' };

    const cashier = db.cashiers.find(
      (c) =>
        c.username.toLowerCase() === cleanId ||
        c.code.toLowerCase() === cleanId ||
        c.id === identifier
    );
    if (!cashier) return { error: 'اسم المستخدم أو الكود غير مسجل في النظام.' };
    if (!cashier.active) return { error: 'هذا الحساب موقوف حالياً. تواصل مع مدير النظام.' };
    if (cashier.pin !== cleanPin) return { error: 'رمز الدخول (PIN) غير صحيح.' };

    return { cashier };
  }

  // ---------- Categories CRUD ----------
  saveCategory(
    db: PosDatabase,
    payload: { code?: string; name: string; iconName: string; imageUrl?: string; active: boolean }
  ): { db: PosDatabase; category?: Category; error?: string } {
    const name = payload.name.trim();
    if (!name) return { db, error: 'اسم التصنيف مطلوب.' };
    if (db.categories.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
      return { db, error: 'هذا التصنيف مسجل بالفعل.' };
    }
    const autoCode = this.getNextCategoryCode(db);
    const category: Category = {
      id: uid('cat'),
      code: autoCode,
      name,
      iconName: payload.iconName || 'UtensilsCrossed',
      imageUrl: payload.imageUrl || undefined,
      active: payload.active,
    };
    const nextDb: PosDatabase = { ...db, categories: [...db.categories, category] };
    this.saveDatabase(nextDb);
    return { db: nextDb, category };
  }

  updateCategory(
    db: PosDatabase,
    id: string,
    payload: { name: string; iconName: string; imageUrl?: string; active: boolean }
  ): { db: PosDatabase; category?: Category; error?: string } {
    const name = payload.name.trim();
    if (!name) return { db, error: 'اسم التصنيف مطلوب.' };
    if (db.categories.some((c) => c.id !== id && c.name.trim().toLowerCase() === name.toLowerCase())) {
      return { db, error: 'اسم التصنيف مستخدم بالفعل.' };
    }
    let updated: Category | undefined;
    const nextCategories = db.categories.map((c) => {
      if (c.id !== id) return c;
      updated = {
        ...c,
        name,
        iconName: payload.iconName || c.iconName,
        imageUrl: payload.imageUrl || undefined,
        active: payload.active,
      };
      return updated;
    });
    if (!updated) return { db, error: 'التصنيف غير موجود.' };
    const nextDb: PosDatabase = { ...db, categories: nextCategories };
    this.saveDatabase(nextDb);
    return { db: nextDb, category: updated };
  }

  deleteCategory(db: PosDatabase, id: string): { db: PosDatabase; error?: string } {
    const linkedCount = db.items.filter((i) => i.categoryId === id).length;
    if (linkedCount > 0) {
      return {
        db,
        error: `لا يمكن حذف هذا التصنيف لأنه مرتبط بـ ${linkedCount} صنف. انقل الأصناف أولاً أو قم بإيقافه.`,
      };
    }
    const nextDb: PosDatabase = {
      ...db,
      categories: db.categories.filter((c) => c.id !== id),
    };
    this.saveDatabase(nextDb);
    return { db: nextDb };
  }

  // ---------- Items CRUD ----------
  saveItem(
    db: PosDatabase,
    payload: { code?: string; name: string; categoryId: string; price: number; active: boolean }
  ): { db: PosDatabase; item: Item; error?: string } {
    const code = this.getNextItemCode(db);
    const name = payload.name.trim();
    if (!name) return { db, item: null as unknown as Item, error: 'اسم الصنف مطلوب.' };
    if (!Number.isFinite(payload.price) || payload.price < 0) {
      return { db, item: null as unknown as Item, error: 'يرجى إدخال سعر بيع صحيح.' };
    }

    const now = new Date().toISOString();
    const item: Item = {
      id: uid('itm'),
      code,
      name,
      categoryId: payload.categoryId || db.categories[0]?.id || 'cat-grills',
      price: roundMoney(payload.price),
      active: payload.active,
      createdAt: now,
      updatedAt: now,
    };
    const nextDb: PosDatabase = { ...db, items: [item, ...db.items] };
    this.saveDatabase(nextDb);
    return { db: nextDb, item };
  }

  updateItem(
    db: PosDatabase,
    id: string,
    payload: { code?: string; name: string; categoryId: string; price: number; active: boolean }
  ): { db: PosDatabase; item?: Item; error?: string } {
    const name = payload.name.trim();
    if (!name) return { db, error: 'اسم الصنف مطلوب.' };
    if (!Number.isFinite(payload.price) || payload.price < 0) {
      return { db, error: 'يرجى إدخال سعر بيع صحيح.' };
    }

    let updated: Item | undefined;
    const nextItems = db.items.map((item) => {
      if (item.id !== id) return item;
      updated = {
        ...item,
        name,
        categoryId: payload.categoryId,
        price: roundMoney(payload.price),
        active: payload.active,
        updatedAt: new Date().toISOString(),
      };
      return updated;
    });

    if (!updated) return { db, error: 'الصنف غير موجود.' };
    const nextDb: PosDatabase = { ...db, items: nextItems };
    this.saveDatabase(nextDb);
    return { db: nextDb, item: updated };
  }

  deleteItem(db: PosDatabase, id: string): PosDatabase {
    const nextDb: PosDatabase = { ...db, items: db.items.filter((i) => i.id !== id) };
    this.saveDatabase(nextDb);
    return nextDb;
  }

  // ---------- Shifts ----------
  getActiveShift(db: PosDatabase): Shift | undefined {
    return db.shifts.find((s) => s.status === 'open');
  }

  openShift(
    db: PosDatabase,
    cashier: Cashier,
    openingFloat: number,
    notes?: string
  ): { db: PosDatabase; shift?: Shift; error?: string } {
    if (this.getActiveShift(db)) {
      return { db, error: 'توجد وردية مفتوحة بالفعل. يجب إغلاقها أولاً.' };
    }
    const cleanFloat = roundMoney(Math.max(0, openingFloat));
    const now = new Date().toISOString();
    const shiftNumber = nextSequentialNumber(
      `SHF-${new Date().getFullYear()}`,
      db.shifts.map((s) => s.shiftNumber)
    );
    const shift: Shift = {
      id: uid('shf'),
      shiftNumber,
      cashierId: cashier.id,
      cashierName: cashier.name,
      status: 'open',
      openedAt: now,
      openingFloat: cleanFloat,
      expectedCash: cleanFloat,
      totalSales: 0,
      totalReturns: 0,
      cashSales: 0,
      cardSales: 0,
      cashReturns: 0,
      invoicesCount: 0,
      returnsCount: 0,
      notes: notes?.trim() || 'وردية جديدة',
    };
    const mv: CashMovement = {
      id: uid('mv'),
      shiftId: shift.id,
      type: 'opening',
      amount: cleanFloat,
      referenceNumber: shift.shiftNumber,
      description: 'رصيد عهدة افتتاحية عند فتح الوردية',
      cashierId: cashier.id,
      cashierName: cashier.name,
      createdAt: now,
    };
    const nextDb: PosDatabase = {
      ...db,
      shifts: [...db.shifts, shift],
      cashMovements: [...db.cashMovements, mv],
    };
    this.saveDatabase(nextDb);
    return { db: nextDb, shift };
  }

  closeShift(
    db: PosDatabase,
    shiftId: string,
    cashier: Cashier,
    countedCash: number,
    notes?: string
  ): { db: PosDatabase; shift?: Shift; error?: string } {
    const target = db.shifts.find((s) => s.id === shiftId);
    if (!target || target.status !== 'open') {
      return { db, error: 'لا توجد وردية مفتوحة لإغلاقها.' };
    }
    const cleanCounted = roundMoney(Math.max(0, countedCash));
    const variance = calculateShiftVariance(target.expectedCash, cleanCounted);
    const now = new Date().toISOString();
    const closedShift: Shift = {
      ...target,
      status: 'closed',
      closedAt: now,
      countedCash: cleanCounted,
      variance,
      notes: notes?.trim() || target.notes,
    };
    const mv: CashMovement = {
      id: uid('mv'),
      shiftId: target.id,
      type: 'closing',
      amount: 0,
      referenceNumber: target.shiftNumber,
      description: `إغلاق الوردية — الفعلي: ${cleanCounted.toFixed(2)}، المتوقع: ${target.expectedCash.toFixed(2)}، الفرق: ${variance.toFixed(2)}`,
      cashierId: cashier.id,
      cashierName: cashier.name,
      createdAt: now,
    };
    const nextDb: PosDatabase = {
      ...db,
      shifts: db.shifts.map((s) => (s.id === shiftId ? closedShift : s)),
      cashMovements: [...db.cashMovements, mv],
    };
    this.saveDatabase(nextDb);
    return { db: nextDb, shift: closedShift };
  }

  // ---------- Cash Movements ----------
  addManualCashMovement(
    db: PosDatabase,
    cashier: Cashier,
    type: 'cash_in' | 'cash_out',
    amount: number,
    description: string
  ): { db: PosDatabase; error?: string } {
    const activeShift = this.getActiveShift(db);
    if (!activeShift) return { db, error: 'يجب فتح وردية قبل تسجيل حركة نقدية.' };
    const cleanAmount = roundMoney(Math.max(0, amount));
    if (cleanAmount <= 0) return { db, error: 'يرجى إدخال مبلغ أكبر من صفر.' };
    if (!description.trim()) return { db, error: 'يرجى كتابة بيان/سبب الحركة النقدية.' };

    const signed = type === 'cash_in' ? cleanAmount : -cleanAmount;
    const now = new Date().toISOString();
    const ref = nextSequentialNumber(
      type === 'cash_in' ? 'IN' : 'EXP',
      db.cashMovements.map((m) => m.referenceNumber || '')
    );
    const mv: CashMovement = {
      id: uid('mv'),
      shiftId: activeShift.id,
      type,
      amount: signed,
      referenceNumber: ref,
      description: description.trim(),
      cashierId: cashier.id,
      cashierName: cashier.name,
      createdAt: now,
    };
    const updatedShift: Shift = {
      ...activeShift,
      expectedCash: roundMoney(activeShift.expectedCash + signed),
    };
    const nextDb: PosDatabase = {
      ...db,
      shifts: db.shifts.map((s) => (s.id === activeShift.id ? updatedShift : s)),
      cashMovements: [...db.cashMovements, mv],
    };
    this.saveDatabase(nextDb);
    return { db: nextDb };
  }

  // ---------- Sales Invoices ----------
  createInvoice(
    db: PosDatabase,
    params: {
      cashier: Cashier;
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
    }
  ): { db: PosDatabase; invoice?: SalesInvoice; error?: string } {
    const activeShift = this.getActiveShift(db);
    if (!activeShift) return { db, error: 'لا توجد وردية مفتوحة. افتح وردية أولاً من شاشة التقارير > الوردية.' };
    if (!params.lines.length) return { db, error: 'السلة فارغة. أضف صنفاً واحداً على الأقل.' };

    const calc = calculateInvoiceTotals({
      lines: params.lines,
      discountType: params.discountType,
      discountValue: params.discountValue,
      vatEnabled: params.vatEnabled,
      vatRate: db.restaurant.vatRate,
      serviceEnabled: params.serviceEnabled,
      serviceRate: db.restaurant.serviceRate,
      paymentMethod: params.paymentMethod,
      cashPaidInput: params.cashPaidInput,
      cardPaidInput: params.cardPaidInput,
    });

    if (!calc.isPaymentSufficient) {
      return { db, error: 'المبلغ المدفوع أقل من إجمالي الفاتورة.' };
    }

    const now = new Date().toISOString();
    const invoiceNumber = nextSequentialNumber(
      'INV',
      db.invoices.map((i) => i.invoiceNumber)
    );
    const invoice: SalesInvoice = {
      id: uid('inv'),
      invoiceNumber,
      shiftId: activeShift.id,
      cashierId: params.cashier.id,
      cashierName: params.cashier.name,
      orderType: params.orderType,
      tableNumber: params.tableNumber?.trim() || undefined,
      customerName: params.customerName?.trim() || undefined,
      lines: params.lines.map((l) => ({ ...l })),
      subtotal: calc.subtotal,
      discountType: params.discountType,
      discountValue: params.discountValue,
      discountAmount: calc.discountAmount,
      vatEnabled: params.vatEnabled,
      vatRate: db.restaurant.vatRate,
      vatAmount: calc.vatAmount,
      serviceEnabled: params.serviceEnabled,
      serviceRate: db.restaurant.serviceRate,
      serviceAmount: calc.serviceAmount,
      total: calc.total,
      paymentMethod: params.paymentMethod,
      cashPaid: calc.cashPaid,
      cardPaid: calc.cardPaid,
      changeDue: calc.changeDue,
      notes: params.notes?.trim() || undefined,
      createdAt: now,
    };

    // Net cash added to drawer = total cash portion minus change returned
    const cashAddedToDrawer =
      params.paymentMethod === 'cash'
        ? invoice.total
        : params.paymentMethod === 'split'
        ? roundMoney(Math.max(0, invoice.total - invoice.cardPaid))
        : 0;
    const cardAdded =
      params.paymentMethod === 'card'
        ? invoice.total
        : params.paymentMethod === 'split'
        ? invoice.cardPaid
        : 0;

    const updatedShift: Shift = {
      ...activeShift,
      totalSales: roundMoney(activeShift.totalSales + invoice.total),
      cashSales: roundMoney(activeShift.cashSales + cashAddedToDrawer),
      cardSales: roundMoney(activeShift.cardSales + cardAdded),
      expectedCash: roundMoney(activeShift.expectedCash + cashAddedToDrawer),
      invoicesCount: activeShift.invoicesCount + 1,
    };

    const nextMovements = [...db.cashMovements];
    if (cashAddedToDrawer > 0) {
      nextMovements.push({
        id: uid('mv'),
        shiftId: activeShift.id,
        type: 'sale_cash',
        amount: cashAddedToDrawer,
        referenceNumber: invoice.invoiceNumber,
        description:
          params.paymentMethod === 'split'
            ? `جزء نقدي من فاتورة دفع مقسم ${invoice.invoiceNumber}`
            : `تحصيل فاتورة بيع نقدي ${invoice.invoiceNumber}`,
        cashierId: params.cashier.id,
        cashierName: params.cashier.name,
        createdAt: now,
      });
    }

    const nextDb: PosDatabase = {
      ...db,
      invoices: [invoice, ...db.invoices],
      shifts: db.shifts.map((s) => (s.id === activeShift.id ? updatedShift : s)),
      cashMovements: nextMovements,
    };
    this.saveDatabase(nextDb);
    return { db: nextDb, invoice };
  }

  // ---------- Returns ----------
  getPreviouslyReturnedQty(db: PosDatabase, originalInvoiceId: string, itemId: string): number {
    return db.returns
      .filter((r) => r.originalInvoiceId === originalInvoiceId)
      .reduce((sum, r) => {
        const line = r.lines.find((l) => l.itemId === itemId);
        return sum + (line ? line.quantity : 0);
      }, 0);
  }

  createReturn(
    db: PosDatabase,
    params: {
      cashier: Cashier;
      originalInvoice: SalesInvoice;
      lines: ReturnLine[];
      refundMethod: 'cash' | 'card';
      reason: string;
    }
  ): { db: PosDatabase; returnInvoice?: ReturnInvoice; error?: string } {
    const activeShift = this.getActiveShift(db);
    if (!activeShift) return { db, error: 'يجب فتح وردية قبل تسجيل فاتورة مرتجع.' };

    const validLines = params.lines.filter((l) => l.quantity > 0);
    if (!validLines.length) return { db, error: 'يرجى تحديد كمية مرتجع لصنف واحد على الأقل.' };
    if (!params.reason.trim()) return { db, error: 'يرجى إدخال سبب المرتجع.' };

    // Validate against previously returned quantities
    for (const line of validLines) {
      const prev = this.getPreviouslyReturnedQty(db, params.originalInvoice.id, line.itemId);
      const remaining = line.soldQuantity - prev;
      if (line.quantity > remaining) {
        return {
          db,
          error: `الكمية المرتجعة للصنف "${line.name}" تتجاوز الكمية المتبقية القابلة للإرجاع (${remaining}).`,
        };
      }
    }

    const calc = calculateReturnTotals(params.originalInvoice, validLines);
    const now = new Date().toISOString();
    const returnNumber = nextSequentialNumber(
      'RET',
      db.returns.map((r) => r.returnNumber)
    );
    const returnInvoice: ReturnInvoice = {
      id: uid('ret'),
      returnNumber,
      originalInvoiceId: params.originalInvoice.id,
      originalInvoiceNumber: params.originalInvoice.invoiceNumber,
      shiftId: activeShift.id,
      cashierId: params.cashier.id,
      cashierName: params.cashier.name,
      lines: validLines.map((l) => ({ ...l })),
      subtotal: calc.subtotal,
      discountRefund: calc.discountRefund,
      vatRefund: calc.vatRefund,
      serviceRefund: calc.serviceRefund,
      totalRefund: calc.totalRefund,
      refundMethod: params.refundMethod,
      reason: params.reason.trim(),
      createdAt: now,
    };

    const cashOut = params.refundMethod === 'cash' ? returnInvoice.totalRefund : 0;
    const updatedShift: Shift = {
      ...activeShift,
      totalReturns: roundMoney(activeShift.totalReturns + returnInvoice.totalRefund),
      cashReturns: roundMoney(activeShift.cashReturns + cashOut),
      expectedCash: roundMoney(activeShift.expectedCash - cashOut),
      returnsCount: activeShift.returnsCount + 1,
    };

    const nextMovements = [...db.cashMovements];
    if (cashOut > 0) {
      nextMovements.push({
        id: uid('mv'),
        shiftId: activeShift.id,
        type: 'return_cash',
        amount: -cashOut,
        referenceNumber: returnInvoice.returnNumber,
        description: `مرتجع نقدي للفاتورة ${returnInvoice.originalInvoiceNumber}`,
        cashierId: params.cashier.id,
        cashierName: params.cashier.name,
        createdAt: now,
      });
    }

    const nextDb: PosDatabase = {
      ...db,
      returns: [returnInvoice, ...db.returns],
      shifts: db.shifts.map((s) => (s.id === activeShift.id ? updatedShift : s)),
      cashMovements: nextMovements,
    };
    this.saveDatabase(nextDb);
    return { db: nextDb, returnInvoice };
  }

  // ---------- Cashiers ----------
  saveCashier(
    db: PosDatabase,
    payload: {
      code?: string;
      name: string;
      username: string;
      pin: string;
      role: CashierRole;
      assignedShift: string;
      active: boolean;
    }
  ): { db: PosDatabase; cashier?: Cashier; error?: string } {
    if (!payload.name.trim() || !payload.username.trim() || !payload.pin.trim()) {
      return { db, error: 'يرجى إكمال جميع بيانات الكاشير الأساسية.' };
    }
    if (db.cashiers.some((c) => c.username.toLowerCase() === payload.username.trim().toLowerCase())) {
      return { db, error: 'اسم المستخدم مستخدم بالفعل.' };
    }
    const autoCode = this.getNextCashierCode(db);
    const cashier: Cashier = {
      id: uid('csh'),
      code: autoCode,
      name: payload.name.trim(),
      username: payload.username.trim(),
      pin: payload.pin.trim(),
      role: payload.role,
      assignedShift: payload.assignedShift.trim() || 'الكل',
      active: payload.active,
      createdAt: new Date().toISOString(),
    };
    const nextDb: PosDatabase = { ...db, cashiers: [...db.cashiers, cashier] };
    this.saveDatabase(nextDb);
    return { db: nextDb, cashier };
  }

  updateCashier(
    db: PosDatabase,
    id: string,
    payload: Partial<Omit<Cashier, 'id' | 'createdAt'>>
  ): { db: PosDatabase; error?: string } {
    if (payload.username && db.cashiers.some((c) => c.id !== id && c.username.toLowerCase() === payload.username!.toLowerCase())) {
      return { db, error: 'اسم المستخدم مستخدم بالفعل.' };
    }
    if (payload.code && db.cashiers.some((c) => c.id !== id && c.code.toLowerCase() === payload.code!.toLowerCase())) {
      return { db, error: 'كود الكاشير مستخدم بالفعل.' };
    }
    const nextDb: PosDatabase = {
      ...db,
      cashiers: db.cashiers.map((c) => (c.id === id ? { ...c, ...payload } : c)),
    };
    this.saveDatabase(nextDb);
    return { db: nextDb };
  }

  setActiveCashier(db: PosDatabase, cashierId: string): PosDatabase {
    const nextDb: PosDatabase = { ...db, activeCashierId: cashierId };
    this.saveDatabase(nextDb);
    return nextDb;
  }

  // ---------- Permissions ----------
  updateRolePermission(
    db: PosDatabase,
    role: CashierRole,
    key: PermissionKey,
    value: boolean
  ): PosDatabase {
    const nextDb: PosDatabase = {
      ...db,
      rolePermissions: {
        ...db.rolePermissions,
        [role]: {
          ...db.rolePermissions[role],
          [key]: value,
        },
      },
    };
    this.saveDatabase(nextDb);
    return nextDb;
  }

  updateCashierPermissionOverride(
    db: PosDatabase,
    cashierId: string,
    key: PermissionKey,
    value: boolean | undefined
  ): PosDatabase {
    const nextDb: PosDatabase = {
      ...db,
      cashiers: db.cashiers.map((c) => {
        if (c.id !== cashierId) return c;
        const overrides: Partial<PermissionMatrix> = { ...(c.customPermissions || {}) };
        if (value === undefined) {
          delete overrides[key];
        } else {
          overrides[key] = value;
        }
        return { ...c, customPermissions: overrides };
      }),
    };
    this.saveDatabase(nextDb);
    return nextDb;
  }

  resetCashierOverrides(db: PosDatabase, cashierId: string): PosDatabase {
    const nextDb: PosDatabase = {
      ...db,
      cashiers: db.cashiers.map((c) =>
        c.id === cashierId ? { ...c, customPermissions: undefined } : c
      ),
    };
    this.saveDatabase(nextDb);
    return nextDb;
  }

  // ---------- Backup & Restore ----------
  createBackupSnapshot(db: PosDatabase): { db: PosDatabase; snapshot: BackupSnapshot } {
    const now = new Date().toISOString();
    const updatedDb: PosDatabase = { ...db, lastBackupAt: now };
    this.saveDatabase(updatedDb);
    const snapshot: BackupSnapshot = {
      appName: 'كاشير الرضوان للمطاعم',
      schemaVersion: updatedDb.schemaVersion,
      exportedAt: now,
      data: updatedDb,
    };
    return { db: updatedDb, snapshot };
  }

  validateAndRestoreSnapshot(rawJson: string): { db?: PosDatabase; error?: string } {
    try {
      const parsed = JSON.parse(rawJson) as Partial<BackupSnapshot>;
      const candidate = (parsed.data ?? parsed) as PosDatabase;
      if (
        !candidate ||
        !Array.isArray(candidate.items) ||
        !Array.isArray(candidate.cashiers) ||
        !Array.isArray(candidate.invoices) ||
        !Array.isArray(candidate.shifts) ||
        !candidate.rolePermissions
      ) {
        return { error: 'ملف النسخة الاحتياطية غير صالح أو لا يطابق بنية النظام.' };
      }
      this.saveDatabase(candidate);
      return { db: candidate };
    } catch {
      return { error: 'تعذر قراءة ملف JSON. يرجى اختيار ملف نسخة احتياطية سليم.' };
    }
  }
}

export const posService = new PosService();
