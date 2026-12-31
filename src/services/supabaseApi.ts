import type {
  Cashier,
  CashierRole,
  Category,
  DiscountType,
  InvoiceLine,
  Item,
  OrderType,
  PaymentMethod,
  PermissionKey,
  PosDatabase,
  RestaurantInfo,
  ReturnInvoice,
  ReturnLine,
  SalesInvoice,
} from '../types/pos';

import type { LicenseHistoryEntry, LicenseStatus } from '../utils/licenseParser';

// Session token stays strictly in React/JS memory — never persisted to localStorage
let inMemoryToken: string | null = null;
let onLicenseInvalidCallback: ((license: LicenseStatus) => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setOnLicenseInvalid(cb: ((license: LicenseStatus) => void) | null): void {
  onLicenseInvalidCallback = cb;
}

interface ApiResult<T> {
  data?: T;
  error?: string;
  status: number;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  try {
    const res = await fetch(path, { ...options, headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (json?.licenseExpired && json?.license && onLicenseInvalidCallback) {
        onLicenseInvalidCallback(json.license as LicenseStatus);
      }
      return {
        status: res.status,
        error: typeof json?.error === 'string' ? json.error : 'تعذر تنفيذ العملية على الخادم.',
        ...(json?.license ? { data: json as T } : {}),
      };
    }
    return { status: res.status, data: json as T };
  } catch {
    return { status: 0, error: 'تعذر الاتصال بالخادم.' };
  }
}

export interface ServerStatus {
  configured: boolean;
  mode: 'supabase' | 'local';
  restaurant?: RestaurantInfo;
  license?: LicenseStatus;
  error?: string;
}

export const supabaseApi = {
  getStatus: () => request<ServerStatus>('/api/status'),

  login: (identifier: string, pin: string) =>
    request<{ token: string; cashier: Cashier; db: PosDatabase }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, pin }),
    }),

  createCategory: (payload: {
    name: string;
    iconName: string;
    imageUrl?: string;
    active: boolean;
  }) =>
    request<{ db: PosDatabase; category: Category }>('/api/pos/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCategory: (
    id: string,
    payload: { name: string; iconName: string; imageUrl?: string; active: boolean }
  ) =>
    request<{ db: PosDatabase }>(`/api/pos/categories/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteCategory: (id: string) =>
    request<{ db: PosDatabase }>(`/api/pos/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createItem: (payload: {
    name: string;
    categoryId: string;
    price: number;
    active: boolean;
  }) =>
    request<{ db: PosDatabase; item: Item }>('/api/pos/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateItem: (
    id: string,
    payload: { name: string; categoryId: string; price: number; active: boolean }
  ) =>
    request<{ db: PosDatabase }>(`/api/pos/items/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteItem: (id: string) =>
    request<{ db: PosDatabase }>(`/api/pos/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  openShift: (openingFloat: number, notes: string) =>
    request<{ db: PosDatabase }>('/api/pos/shifts/open', {
      method: 'POST',
      body: JSON.stringify({ openingFloat, notes }),
    }),

  closeShift: (shiftId: string, countedCash: number, notes: string) =>
    request<{ db: PosDatabase }>(`/api/pos/shifts/${encodeURIComponent(shiftId)}/close`, {
      method: 'POST',
      body: JSON.stringify({ countedCash, notes }),
    }),

  addCashMovement: (type: 'cash_in' | 'cash_out', amount: number, description: string) =>
    request<{ db: PosDatabase }>('/api/pos/cash-movements', {
      method: 'POST',
      body: JSON.stringify({ type, amount, description }),
    }),

  createInvoice: (payload: {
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
    request<{ db: PosDatabase; invoice: SalesInvoice }>('/api/pos/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createReturn: (payload: {
    originalInvoiceId: string;
    lines: ReturnLine[];
    refundMethod: 'cash' | 'card';
    reason: string;
  }) =>
    request<{ db: PosDatabase; returnInvoice: ReturnInvoice }>('/api/pos/returns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createCashier: (payload: {
    name: string;
    username: string;
    pin: string;
    role: CashierRole;
    assignedShift: string;
    active: boolean;
  }) =>
    request<{ db: PosDatabase; cashier: Cashier }>('/api/pos/cashiers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCashier: (id: string, payload: Partial<Omit<Cashier, 'id' | 'createdAt'>>) =>
    request<{ db: PosDatabase }>(`/api/pos/cashiers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateRolePermission: (role: CashierRole, key: PermissionKey, value: boolean) =>
    request<{ db: PosDatabase }>('/api/pos/permissions/role', {
      method: 'PUT',
      body: JSON.stringify({ role, key, value }),
    }),

  updateCashierOverride: (id: string, key: PermissionKey, value: boolean | undefined) =>
    request<{ db: PosDatabase }>(`/api/pos/permissions/cashier/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ key, value: value === undefined ? null : value }),
    }),

  resetCashierOverrides: (id: string) =>
    request<{ db: PosDatabase }>(`/api/pos/permissions/cashier/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ reset: true }),
    }),

  recordBackupLog: () =>
    request<{ db: PosDatabase }>('/api/pos/backup-log', {
      method: 'POST',
    }),

  getLicenseDetails: () =>
    request<{ license: LicenseStatus; history: LicenseHistoryEntry[]; tableReady: boolean }>(
      '/api/pos/license'
    ),

  activateLicense: (fileName: string, content: string) =>
    request<{ license: LicenseStatus; history: LicenseHistoryEntry[]; tableMissing?: boolean }>(
      '/api/pos/license/activate',
      {
        method: 'POST',
        body: JSON.stringify({ fileName, content }),
      }
    ),

  reactivateLicense: (payload: {
    identifier: string;
    pin: string;
    fileName: string;
    content: string;
  }) =>
    request<{ license: LicenseStatus }>('/api/license/reactivate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
