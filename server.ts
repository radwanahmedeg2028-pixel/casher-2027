import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServer as createViteServer } from 'vite';
import {
  calculateInvoiceTotals,
  calculateReturnTotals,
  calculateShiftVariance,
  roundMoney,
} from './src/services/posMath.ts';
import {
  evaluateLicenseDates,
  maskLicenseKey,
  parseLicenseText,
  type LicenseHistoryEntry,
  type LicenseStatus,
} from './src/utils/licenseParser.ts';
import type {
  Cashier,
  CashierRole,
  CashMovement,
  Category,
  Item,
  PermissionKey,
  PermissionMatrix,
  PosDatabase,
  RestaurantInfo,
  ReturnInvoice,
  ReturnLine,
  SalesInvoice,
  Shift,
} from './src/types/pos.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Signing secret stays strictly in server memory (never hardcoded or sent to client)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

let supabase: SupabaseClient | null = null;
if (isSupabaseConfigured) {
  supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Hash PIN with bcrypt ($2a$ prefix for full PostgreSQL pgcrypto compatibility)
async function hashPinForPostgres(pin: string): Promise<string> {
  const hashed = await bcrypt.hash(pin, 10);
  return hashed.startsWith('$2b$') ? `$2a$${hashed.slice(4)}` : hashed;
}

// Verify cashier credentials via bcrypt directly (fallback-safe with verify_cashier_login RPC)
async function verifyCashierCredentials(
  sb: SupabaseClient,
  identifier: string,
  pin: string
): Promise<{ row: Record<string, unknown> | null; error?: string }> {
  const trimmedId = identifier.trim();
  const safeId = trimmedId.replace(/[,()*%_\\]/g, '');
  if (!safeId) return { row: null };

  const { data: rows, error } = await sb
    .from('cashiers')
    .select('id, code, name, username, pin_hash, role, assigned_shift, active, custom_permissions, created_at')
    .or(`username.ilike.${safeId},code.ilike.${safeId}`)
    .limit(5);

  if (!error && Array.isArray(rows) && rows.length > 0) {
    const lower = trimmedId.toLowerCase();
    const candidate = rows.find((r) => {
      const rec = r as Record<string, unknown>;
      return (
        String(rec.username || '').toLowerCase() === lower ||
        String(rec.code || '').toLowerCase() === lower
      );
    }) as Record<string, unknown> | undefined;
    if (!candidate || !candidate.active) return { row: null };
    const storedHash = typeof candidate.pin_hash === 'string' ? candidate.pin_hash : '';
    if (!storedHash) return { row: null };
    // Support standard bcrypt ($2a$/$2b$) directly in Node
    if (storedHash.startsWith('$2')) {
      const normalized = storedHash.startsWith('$2a$') ? `$2b$${storedHash.slice(4)}` : storedHash;
      const ok = (await bcrypt.compare(pin, storedHash)) || (await bcrypt.compare(pin, normalized));
      if (!ok) return { row: null };
      return { row: candidate };
    }
  }

  // Fallback to PostgreSQL RPC if schema uses a custom hash column or format
  const { data: rpcData, error: rpcErr } = await sb.rpc('verify_cashier_login', {
    p_identifier: trimmedId,
    p_pin: pin,
  });
  if (rpcErr) {
    console.error('[auth] verify fallback rpc error:', rpcErr);
    return { row: null, error: 'تعذر التحقق من بيانات الدخول.' };
  }
  const rpcRow = Array.isArray(rpcData) ? rpcData[0] : rpcData;
  return { row: rpcRow ? (rpcRow as Record<string, unknown>) : null };
}

// ---------- Session Token Helpers (HMAC-SHA256) ----------
interface SessionPayload {
  cashierId: string;
  role: CashierRole;
  exp: number;
}

function signSession(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySession(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.cashierId || !payload.role || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------- Safe URL Validation ----------
function sanitizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const val = raw.trim();
  if (!val) return null;
  if (val.startsWith('/src/assets/')) return val;
  if (/^https?:\/\//i.test(val)) return val;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(val) && val.length <= 450_000) {
    return val;
  }
  return null;
}

// ---------- DB Row Mappers (snake_case <-> camelCase) ----------
function mapRestaurant(row: Record<string, unknown> | null): RestaurantInfo {
  return {
    name: String(row?.name ?? 'مطعم الرضوان للمشويات والمأكولات'),
    branchName: String(row?.branch_name ?? 'الفرع الرئيسي'),
    phone: String(row?.phone ?? ''),
    address: String(row?.address ?? ''),
    taxNumber: String(row?.tax_number ?? ''),
    vatRate: Number(row?.vat_rate ?? 14),
    serviceRate: Number(row?.service_rate ?? 12),
    currency: String(row?.currency ?? 'ج.م'),
  };
}

function mapCategory(row: Record<string, unknown>): Category {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    iconName: String(row.icon_name || 'UtensilsCrossed'),
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    active: Boolean(row.active),
  };
}

function mapItem(row: Record<string, unknown>): Item {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    categoryId: String(row.category_id),
    price: Number(row.price),
    active: Boolean(row.active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCashier(row: Record<string, unknown>): Cashier {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    username: String(row.username),
    pin: '', // Never expose PINs or hashes to the browser
    role: row.role as CashierRole,
    assignedShift: String(row.assigned_shift || 'الكل'),
    active: Boolean(row.active),
    customPermissions:
      row.custom_permissions && typeof row.custom_permissions === 'object'
        ? (row.custom_permissions as Partial<PermissionMatrix>)
        : undefined,
    createdAt: String(row.created_at),
  };
}

const PERM_KEYS: PermissionKey[] = [
  'tab_categories',
  'tab_items',
  'tab_sales',
  'tab_returns',
  'tab_reports',
  'report_cash',
  'report_shifts',
  'report_sales',
  'tab_cashiers',
  'tab_permissions',
  'action_backup',
  'action_discount',
  'action_void_item',
  'action_create_return',
  'action_manage_categories',
  'action_manage_items',
  'action_cash_adjust',
  'action_shift_control',
  'action_print_export',
];

function mapPermissionsRow(row: Record<string, unknown>): PermissionMatrix {
  const out = {} as PermissionMatrix;
  for (const key of PERM_KEYS) {
    out[key] = Boolean(row[key]);
  }
  return out;
}

function mapShift(row: Record<string, unknown>): Shift {
  return {
    id: String(row.id),
    shiftNumber: String(row.shift_number),
    cashierId: String(row.cashier_id),
    cashierName: String(row.cashier_name),
    status: row.status as 'open' | 'closed',
    openedAt: String(row.opened_at),
    closedAt: row.closed_at ? String(row.closed_at) : undefined,
    openingFloat: Number(row.opening_float),
    expectedCash: Number(row.expected_cash),
    countedCash: row.counted_cash !== null && row.counted_cash !== undefined ? Number(row.counted_cash) : undefined,
    variance: row.variance !== null && row.variance !== undefined ? Number(row.variance) : undefined,
    totalSales: Number(row.total_sales),
    totalReturns: Number(row.total_returns),
    cashSales: Number(row.cash_sales),
    cardSales: Number(row.card_sales),
    cashReturns: Number(row.cash_returns),
    invoicesCount: Number(row.invoices_count),
    returnsCount: Number(row.returns_count),
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapCashMovement(row: Record<string, unknown>): CashMovement {
  return {
    id: String(row.id),
    shiftId: String(row.shift_id),
    type: row.type as CashMovement['type'],
    amount: Number(row.amount),
    referenceNumber: row.reference_number ? String(row.reference_number) : undefined,
    description: String(row.description),
    cashierId: String(row.cashier_id),
    cashierName: String(row.cashier_name),
    createdAt: String(row.created_at),
  };
}

async function fetchFullDatabase(sb: SupabaseClient, activeCashierId: string): Promise<PosDatabase> {
  const [
    settingsRes,
    catRes,
    itemRes,
    cashierRes,
    permsRes,
    shiftRes,
    invRes,
    invLinesRes,
    retRes,
    retLinesRes,
    mvRes,
    backupRes,
  ] = await Promise.all([
    sb.from('restaurant_settings').select('*').limit(1).maybeSingle(),
    sb.from('categories').select('*').order('code', { ascending: true }),
    sb.from('items').select('*').order('created_at', { ascending: false }),
    sb
      .from('cashiers')
      .select('id, code, name, username, role, assigned_shift, active, custom_permissions, created_at')
      .order('code', { ascending: true }),
    sb.from('role_permissions').select('*'),
    sb.from('shifts').select('*').order('opened_at', { ascending: false }),
    sb.from('sales_invoices').select('*').order('created_at', { ascending: false }).limit(500),
    sb.from('sales_invoice_lines').select('*'),
    sb.from('return_invoices').select('*').order('created_at', { ascending: false }).limit(300),
    sb.from('return_invoice_lines').select('*'),
    sb.from('cash_movements').select('*').order('created_at', { ascending: false }).limit(600),
    sb.from('backup_logs').select('exported_at').order('exported_at', { ascending: false }).limit(1).maybeSingle(),
  ]);

  const rolePermissions = {} as Record<CashierRole, PermissionMatrix>;
  for (const row of (permsRes.data || []) as Record<string, unknown>[]) {
    rolePermissions[row.role as CashierRole] = mapPermissionsRow(row);
  }

  const invLinesMap = new Map<string, SalesInvoice['lines']>();
  for (const l of (invLinesRes.data || []) as Record<string, unknown>[]) {
    const invId = String(l.invoice_id);
    const arr = invLinesMap.get(invId) || [];
    arr.push({
      itemId: String(l.item_id || l.code),
      code: String(l.code),
      name: String(l.name),
      unitPrice: Number(l.unit_price),
      quantity: Number(l.quantity),
      lineTotal: Number(l.line_total),
    });
    invLinesMap.set(invId, arr);
  }

  const invoices: SalesInvoice[] = ((invRes.data || []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    invoiceNumber: String(r.invoice_number),
    shiftId: String(r.shift_id),
    cashierId: String(r.cashier_id),
    cashierName: String(r.cashier_name),
    orderType: r.order_type as SalesInvoice['orderType'],
    tableNumber: r.table_number ? String(r.table_number) : undefined,
    customerName: r.customer_name ? String(r.customer_name) : undefined,
    lines: invLinesMap.get(String(r.id)) || [],
    subtotal: Number(r.subtotal),
    discountType: r.discount_type as SalesInvoice['discountType'],
    discountValue: Number(r.discount_value),
    discountAmount: Number(r.discount_amount),
    vatEnabled: Boolean(r.vat_enabled),
    vatRate: Number(r.vat_rate),
    vatAmount: Number(r.vat_amount),
    serviceEnabled: Boolean(r.service_enabled),
    serviceRate: Number(r.service_rate),
    serviceAmount: Number(r.service_amount),
    total: Number(r.total),
    paymentMethod: r.payment_method as SalesInvoice['paymentMethod'],
    cashPaid: Number(r.cash_paid),
    cardPaid: Number(r.card_paid),
    changeDue: Number(r.change_due),
    notes: r.notes ? String(r.notes) : undefined,
    createdAt: String(r.created_at),
  }));

  const retLinesMap = new Map<string, ReturnLine[]>();
  for (const l of (retLinesRes.data || []) as Record<string, unknown>[]) {
    const retId = String(l.return_invoice_id);
    const arr = retLinesMap.get(retId) || [];
    arr.push({
      itemId: String(l.item_id || l.code),
      code: String(l.code),
      name: String(l.name),
      unitPrice: Number(l.unit_price),
      soldQuantity: Number(l.sold_quantity),
      quantity: Number(l.quantity),
      lineTotal: Number(l.line_total),
    });
    retLinesMap.set(retId, arr);
  }

  const returns: ReturnInvoice[] = ((retRes.data || []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    returnNumber: String(r.return_number),
    originalInvoiceId: String(r.original_invoice_id),
    originalInvoiceNumber: String(r.original_invoice_number),
    shiftId: String(r.shift_id),
    cashierId: String(r.cashier_id),
    cashierName: String(r.cashier_name),
    lines: retLinesMap.get(String(r.id)) || [],
    subtotal: Number(r.subtotal),
    discountRefund: Number(r.discount_refund),
    vatRefund: Number(r.vat_refund),
    serviceRefund: Number(r.service_refund),
    totalRefund: Number(r.total_refund),
    refundMethod: r.refund_method as 'cash' | 'card',
    reason: String(r.reason),
    createdAt: String(r.created_at),
  }));

  return {
    schemaVersion: 1,
    restaurant: mapRestaurant((settingsRes.data as Record<string, unknown>) || null),
    categories: ((catRes.data || []) as Record<string, unknown>[]).map(mapCategory),
    items: ((itemRes.data || []) as Record<string, unknown>[]).map(mapItem),
    cashiers: ((cashierRes.data || []) as Record<string, unknown>[]).map(mapCashier),
    rolePermissions,
    shifts: ((shiftRes.data || []) as Record<string, unknown>[]).map(mapShift),
    invoices,
    returns,
    cashMovements: ((mvRes.data || []) as Record<string, unknown>[]).map(mapCashMovement),
    activeCashierId,
    lastBackupAt: backupRes.data?.exported_at ? String(backupRes.data.exported_at) : null,
  };
}

// ---------- Auth & Permission Middleware ----------
interface AuthedRequest extends Request {
  session?: SessionPayload;
  cashier?: Cashier;
  permissions?: PermissionMatrix;
}

const LICENSE_FILE_PATH = path.resolve(__dirname, 'license.txt');
const MAX_LICENSE_CONTENT_CHARS = 64 * 1024;

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (typeof err.message === 'string' && /app_licenses/i.test(err.message) && /not found|does not exist/i.test(err.message))
  );
}

function mapLicenseHistoryRow(row: Record<string, unknown>): LicenseHistoryEntry {
  return {
    id: String(row.id),
    licenseKey: String(row.license_key),
    customerName: row.customer_name ? String(row.customer_name) : undefined,
    startDate: row.start_date ? String(row.start_date).slice(0, 10) : undefined,
    expiresAt: String(row.expires_at).slice(0, 10),
    fileName: row.file_name ? String(row.file_name) : undefined,
    active: Boolean(row.active),
    activatedBy: row.activated_by_name ? String(row.activated_by_name) : undefined,
    activatedAt: String(row.activated_at),
  };
}

function readLicenseFileStatus(): LicenseStatus {
  try {
    if (!fs.existsSync(LICENSE_FILE_PATH)) {
      return parseLicenseText(null, new Date(), 'file');
    }
    const content = fs.readFileSync(LICENSE_FILE_PATH, 'utf8');
    return parseLicenseText(content, new Date(), 'file');
  } catch (err) {
    console.error('[license] file read error:', err);
    return parseLicenseText(null, new Date(), 'file');
  }
}

async function readActiveLicense(): Promise<{ license: LicenseStatus; tableReady: boolean }> {
  if (supabase) {
    try {
      const { data: row, error } = await supabase
        .from('app_licenses')
        .select('id, license_key, customer_name, start_date, expires_at, file_name, active, activated_by_name, activated_at')
        .eq('active', true)
        .order('activated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) {
          return { license: readLicenseFileStatus(), tableReady: false };
        }
        console.error('[license] db read error:', error);
        return { license: readLicenseFileStatus(), tableReady: true };
      }

      if (row) {
        const status = evaluateLicenseDates({
          expiresAt: String(row.expires_at).slice(0, 10),
          startDate: row.start_date ? String(row.start_date).slice(0, 10) : null,
          licenseKey: String(row.license_key),
          customerNote: row.customer_name ? String(row.customer_name) : undefined,
          source: 'database',
          activatedAt: String(row.activated_at),
          activatedBy: row.activated_by_name ? String(row.activated_by_name) : undefined,
          now: new Date(),
        });
        return { license: status, tableReady: true };
      }

      return { license: readLicenseFileStatus(), tableReady: true };
    } catch (err) {
      console.error('[license] db read exception:', err);
      return { license: readLicenseFileStatus(), tableReady: true };
    }
  }
  return { license: readLicenseFileStatus(), tableReady: false };
}

async function fetchLicenseHistory(): Promise<{ history: LicenseHistoryEntry[]; tableReady: boolean }> {
  if (!supabase) return { history: [], tableReady: false };
  const { data, error } = await supabase
    .from('app_licenses')
    .select('id, license_key, customer_name, start_date, expires_at, file_name, active, activated_by_name, activated_at')
    .order('activated_at', { ascending: false })
    .limit(25);
  if (error) {
    if (isMissingTableError(error)) return { history: [], tableReady: false };
    console.error('[license] history error:', error);
    return { history: [], tableReady: true };
  }
  return {
    history: ((data || []) as Record<string, unknown>[]).map(mapLicenseHistoryRow),
    tableReady: true,
  };
}

async function saveLicenseToDatabase(params: {
  parsed: LicenseStatus;
  fileName: string;
  rawContent: string;
  activatedById: string | null;
  activatedByName: string;
}): Promise<{ error?: string; tableMissing?: boolean }> {
  if (!supabase) return { error: 'قاعدة بيانات Supabase غير مهيأة.' };
  const { error: deactErr } = await supabase
    .from('app_licenses')
    .update({ active: false })
    .eq('active', true);

  if (deactErr && isMissingTableError(deactErr)) {
    return {
      error: 'جدول app_licenses غير موجود بعد في قاعدة بيانات Supabase. يرجى تشغيل كود SQL الخاص بالجدول أولاً.',
      tableMissing: true,
    };
  }

  const { error: insErr } = await supabase.from('app_licenses').insert({
    license_key: params.parsed.licenseKey!,
    customer_name: params.parsed.customerNote || null,
    start_date: params.parsed.startDate || null,
    expires_at: params.parsed.expiresAt!,
    file_name: params.fileName.slice(0, 120),
    raw_content: params.rawContent.slice(0, MAX_LICENSE_CONTENT_CHARS),
    active: true,
    activated_by_id: params.activatedById,
    activated_by_name: params.activatedByName,
  });

  if (insErr) {
    if (isMissingTableError(insErr)) {
      return {
        error: 'جدول app_licenses غير موجود بعد في قاعدة بيانات Supabase. يرجى تشغيل كود SQL الخاص بالجدول أولاً.',
        tableMissing: true,
      };
    }
    console.error('[license] insert error:', insErr);
    return { error: 'تعذر حفظ مفتاح الترخيص في قاعدة البيانات.' };
  }
  return {};
}

function maskPublicLicense(license: LicenseStatus): LicenseStatus {
  return {
    ...license,
    licenseKey: maskLicenseKey(license.licenseKey),
  };
}

async function requireValidLicense(_req: Request, res: Response, next: NextFunction): Promise<void> {
  const { license } = await readActiveLicense();
  if (!license.valid) {
    res.status(403).json({
      error: license.message,
      licenseExpired: true,
      license: maskPublicLicense(license),
    });
    return;
  }
  next();
}

function requireSupabase(_req: Request, res: Response, next: NextFunction): void {
  if (!supabase) {
    res.status(503).json({ error: 'قاعدة بيانات Supabase غير مهيأة بعد.' });
    return;
  }
  next();
}

async function requireAuthInternal(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
  skipLicenseCheck: boolean
): Promise<void> {
  if (!skipLicenseCheck) {
    const { license } = await readActiveLicense();
    if (!license.valid) {
      res.status(403).json({
        error: license.message,
        licenseExpired: true,
        license: maskPublicLicense(license),
      });
      return;
    }
  }
  if (!supabase) {
    res.status(503).json({ error: 'قاعدة بيانات Supabase غير مهيأة بعد.' });
    return;
  }
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const session = token ? verifySession(token) : null;
  if (!session) {
    res.status(401).json({ error: 'انتهت الجلسة. يرجى تسجيل الدخول مجدداً.' });
    return;
  }
  try {
    const { data: cashierRow, error } = await supabase
      .from('cashiers')
      .select('id, code, name, username, role, assigned_shift, active, custom_permissions, created_at')
      .eq('id', session.cashierId)
      .maybeSingle();

    if (error || !cashierRow || !cashierRow.active) {
      res.status(401).json({ error: 'الحساب غير صالح أو موقوف.' });
      return;
    }

    const { data: permRow } = await supabase
      .from('role_permissions')
      .select('*')
      .eq('role', cashierRow.role)
      .maybeSingle();

    const basePerms = permRow
      ? mapPermissionsRow(permRow as Record<string, unknown>)
      : ({} as PermissionMatrix);
    const custom =
      cashierRow.custom_permissions && typeof cashierRow.custom_permissions === 'object'
        ? (cashierRow.custom_permissions as Partial<PermissionMatrix>)
        : {};
    for (const [k, v] of Object.entries(custom)) {
      if (typeof v === 'boolean' && PERM_KEYS.includes(k as PermissionKey)) {
        basePerms[k as PermissionKey] = v;
      }
    }

    req.session = session;
    req.cashier = mapCashier(cashierRow as Record<string, unknown>);
    req.permissions = basePerms;
    next();
  } catch (err) {
    console.error('[auth] error:', err);
    res.status(500).json({ error: 'تعذر التحقق من الجلسة.' });
  }
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuthInternal(req, res, next, false);
}

async function requireAuthAllowExpired(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuthInternal(req, res, next, true);
}

function checkPermission(req: AuthedRequest, res: Response, key: PermissionKey): boolean {
  if (!req.permissions?.[key]) {
    res.status(403).json({ error: 'ليس لديك صلاحية تنفيذ هذا الإجراء.' });
    return false;
  }
  return true;
}

// ---------- Server Bootstrap ----------
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Public connection status + masked license status (never exposes keys, URLs, or user lists)
  app.get('/api/status', async (_req, res) => {
    const { license } = await readActiveLicense();
    const publicLicense = maskPublicLicense(license);
    if (!supabase) {
      res.json({ configured: false, mode: 'local', license: publicLicense });
      return;
    }
    try {
      const { data: settings, error } = await supabase
        .from('restaurant_settings')
        .select('*')
        .limit(1)
        .maybeSingle();
      if (error) {
        console.error('[status] supabase error:', error);
        res.status(503).json({
          configured: true,
          mode: 'supabase',
          license: publicLicense,
          error: 'تعذر الاتصال بقاعدة بيانات Supabase أو أن الجداول لم يتم إنشاؤها بعد.',
        });
        return;
      }
      res.json({
        configured: true,
        mode: 'supabase',
        license: publicLicense,
        restaurant: mapRestaurant((settings as Record<string, unknown>) || null),
      });
    } catch (err) {
      console.error('[status] supabase error:', err);
      res.status(503).json({
        configured: true,
        mode: 'supabase',
        license: publicLicense,
        error: 'تعذر الاتصال بقاعدة بيانات Supabase.',
      });
    }
  });

  // Reactivate an expired license from the lock screen (requires admin credentials in Supabase mode)
  app.post('/api/license/reactivate', requireSupabase, async (req, res) => {
    try {
      const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : 'license.txt';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';

      if (!identifier || !pin) {
        res.status(400).json({ error: 'يرجى إدخال اسم المستخدم والرقم السري لمدير النظام.' });
        return;
      }
      if (!content || content.length > MAX_LICENSE_CONTENT_CHARS) {
        res.status(400).json({ error: 'محتوى ملف الترخيص غير صالح أو يتجاوز الحجم المسموح.' });
        return;
      }

      const parsed = parseLicenseText(content, new Date(), 'database');
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.message });
        return;
      }
      if (!parsed.licenseKey || parsed.licenseKey.trim().length < 4) {
        res.status(400).json({ error: 'يجب أن يحتوي الملف على مفتاح ترخيص صالح (KEY=...).' });
        return;
      }

      const { row, error: loginErr } = await verifyCashierCredentials(supabase!, identifier, pin);
      if (loginErr || !row) {
        res.status(401).json({ error: 'بيانات مدير النظام غير صحيحة أو الحساب موقوف.' });
        return;
      }
      if (row.role !== 'admin') {
        res.status(403).json({ error: 'تجديد الترخيص متاح فقط لمدير النظام.' });
        return;
      }

      const saveRes = await saveLicenseToDatabase({
        parsed,
        fileName,
        rawContent: content,
        activatedById: String(row.id),
        activatedByName: String(row.name),
      });
      if (saveRes.error) {
        res.status(400).json({ error: saveRes.error, tableMissing: saveRes.tableMissing });
        return;
      }

      const { license } = await readActiveLicense();
      res.json({ license: maskPublicLicense(license) });
    } catch (err) {
      console.error('[license.reactivate] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تفعيل ملف الترخيص.' });
    }
  });

  // Internal License Management (authenticated admin / tab_permissions)
  app.get('/api/pos/license', requireAuthAllowExpired, async (req: AuthedRequest, res) => {
    if (req.cashier?.role !== 'admin' && !req.permissions?.tab_permissions) {
      res.status(403).json({ error: 'ليس لديك صلاحية عرض إدارة التراخيص.' });
      return;
    }
    try {
      const [{ license, tableReady }, historyRes] = await Promise.all([
        readActiveLicense(),
        fetchLicenseHistory(),
      ]);
      res.json({
        license,
        history: historyRes.history,
        tableReady: tableReady && historyRes.tableReady,
      });
    } catch (err) {
      console.error('[license.get] error:', err);
      res.status(500).json({ error: 'تعذر تحميل بيانات الترخيص.' });
    }
  });

  app.post('/api/pos/license/activate', requireAuthAllowExpired, async (req: AuthedRequest, res) => {
    if (req.cashier?.role !== 'admin' && !req.permissions?.tab_permissions) {
      res.status(403).json({ error: 'ليس لديك صلاحية تفعيل التراخيص.' });
      return;
    }
    try {
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : 'license.txt';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      if (!content || content.length > MAX_LICENSE_CONTENT_CHARS) {
        res.status(400).json({ error: 'محتوى ملف الترخيص غير صالح أو يتجاوز 64 كيلوبايت.' });
        return;
      }

      const parsed = parseLicenseText(content, new Date(), 'database');
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.message });
        return;
      }
      if (!parsed.licenseKey || parsed.licenseKey.trim().length < 4) {
        res.status(400).json({ error: 'يجب أن يحتوي ملف الترخيص على مفتاح صالح (KEY=...).' });
        return;
      }

      const saveRes = await saveLicenseToDatabase({
        parsed,
        fileName,
        rawContent: content,
        activatedById: req.cashier!.id,
        activatedByName: req.cashier!.name,
      });
      if (saveRes.error) {
        res.status(400).json({ error: saveRes.error, tableMissing: saveRes.tableMissing });
        return;
      }

      const [{ license }, { history }] = await Promise.all([
        readActiveLicense(),
        fetchLicenseHistory(),
      ]);
      res.json({ license, history });
    } catch (err) {
      console.error('[license.activate] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء حفظ مفتاح الترخيص في قاعدة البيانات.' });
    }
  });

  // Server-side PIN Login via PostgreSQL verify_cashier_login RPC
  app.post('/api/auth/login', requireValidLicense, requireSupabase, async (req, res) => {
    try {
      const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      if (!identifier || !pin) {
        res.status(400).json({ error: 'يرجى إدخال اسم المستخدم والرقم السري.' });
        return;
      }

      const { row, error } = await verifyCashierCredentials(supabase!, identifier, pin);
      if (error) {
        res.status(500).json({ error });
        return;
      }
      if (!row) {
        res.status(401).json({ error: 'بيانات الدخول غير صحيحة أو الحساب موقوف.' });
        return;
      }

      const cashier = mapCashier(row as Record<string, unknown>);
      const token = signSession({
        cashierId: cashier.id,
        role: cashier.role,
        exp: Date.now() + SESSION_TTL_MS,
      });
      const db = await fetchFullDatabase(supabase!, cashier.id);
      res.json({ token, cashier, db });
    } catch (err) {
      console.error('[login] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الدخول.' });
    }
  });

  // Full database snapshot (authenticated)
  app.get('/api/pos/state', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[state] error:', err);
      res.status(500).json({ error: 'تعذر تحميل بيانات النظام.' });
    }
  });

  // ---------- Categories ----------
  app.post('/api/pos/categories', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_manage_categories')) return;
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const iconName = typeof req.body?.iconName === 'string' ? req.body.iconName.trim() : 'UtensilsCrossed';
      const active = req.body?.active !== false;
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      if (!name) {
        res.status(400).json({ error: 'اسم التصنيف مطلوب.' });
        return;
      }
      const { data, error } = await supabase!
        .from('categories')
        .insert({ name, icon_name: iconName, image_url: imageUrl, active })
        .select('*')
        .single();
      if (error) {
        res.status(400).json({ error: error.code === '23505' ? 'هذا التصنيف مسجل بالفعل.' : 'تعذر حفظ التصنيف.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db, category: mapCategory(data as Record<string, unknown>) });
    } catch (err) {
      console.error('[categories.create] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء حفظ التصنيف.' });
    }
  });

  app.put('/api/pos/categories/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_manage_categories')) return;
    try {
      const id = String(req.params.id);
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const iconName = typeof req.body?.iconName === 'string' ? req.body.iconName.trim() : 'UtensilsCrossed';
      const active = req.body?.active !== false;
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      if (!name) {
        res.status(400).json({ error: 'اسم التصنيف مطلوب.' });
        return;
      }
      const { error } = await supabase!
        .from('categories')
        .update({ name, icon_name: iconName, image_url: imageUrl, active })
        .eq('id', id);
      if (error) {
        res.status(400).json({ error: error.code === '23505' ? 'اسم التصنيف مستخدم بالفعل.' : 'تعذر تعديل التصنيف.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[categories.update] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تعديل التصنيف.' });
    }
  });

  app.delete('/api/pos/categories/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_manage_categories')) return;
    try {
      const id = String(req.params.id);
      const { count } = await supabase!
        .from('items')
        .select('id', { count: 'exact', head: true })
        .eq('category_id', id);
      if ((count || 0) > 0) {
        res.status(400).json({ error: `لا يمكن حذف هذا التصنيف لأنه مرتبط بـ ${count} صنف.` });
        return;
      }
      const { error } = await supabase!.from('categories').delete().eq('id', id);
      if (error) {
        res.status(400).json({ error: 'تعذر حذف التصنيف.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[categories.delete] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء حذف التصنيف.' });
    }
  });

  // ---------- Items ----------
  app.post('/api/pos/items', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_manage_items')) return;
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const categoryId = typeof req.body?.categoryId === 'string' ? req.body.categoryId : '';
      const price = Number(req.body?.price);
      const active = req.body?.active !== false;
      if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
        res.status(400).json({ error: 'يرجى إدخال بيانات الصنف بشكل صحيح.' });
        return;
      }
      const { data, error } = await supabase!
        .from('items')
        .insert({ name, category_id: categoryId, price: roundMoney(price), active })
        .select('*')
        .single();
      if (error) {
        res.status(400).json({ error: 'تعذر حفظ الصنف.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db, item: mapItem(data as Record<string, unknown>) });
    } catch (err) {
      console.error('[items.create] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء حفظ الصنف.' });
    }
  });

  app.put('/api/pos/items/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_manage_items')) return;
    try {
      const id = String(req.params.id);
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const categoryId = typeof req.body?.categoryId === 'string' ? req.body.categoryId : '';
      const price = Number(req.body?.price);
      const active = req.body?.active !== false;
      if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
        res.status(400).json({ error: 'يرجى إدخال بيانات الصنف بشكل صحيح.' });
        return;
      }
      const { error } = await supabase!
        .from('items')
        .update({ name, category_id: categoryId, price: roundMoney(price), active })
        .eq('id', id);
      if (error) {
        res.status(400).json({ error: 'تعذر تعديل الصنف.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[items.update] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تعديل الصنف.' });
    }
  });

  app.delete('/api/pos/items/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_manage_items')) return;
    try {
      const { error } = await supabase!.from('items').delete().eq('id', String(req.params.id));
      if (error) {
        res.status(400).json({ error: 'تعذر حذف الصنف.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[items.delete] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء حذف الصنف.' });
    }
  });

  // ---------- Shifts ----------
  app.post('/api/pos/shifts/open', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_shift_control')) return;
    try {
      const openingFloat = roundMoney(Math.max(0, Number(req.body?.openingFloat || 0)));
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : 'وردية جديدة';
      const { data: existing } = await supabase!
        .from('shifts')
        .select('id')
        .eq('status', 'open')
        .maybeSingle();
      if (existing) {
        res.status(400).json({ error: 'توجد وردية مفتوحة بالفعل. أغلقها أولاً.' });
        return;
      }
      const { data: shiftRow, error } = await supabase!
        .from('shifts')
        .insert({
          cashier_id: req.cashier!.id,
          cashier_name: req.cashier!.name,
          status: 'open',
          opening_float: openingFloat,
          expected_cash: openingFloat,
          notes,
        })
        .select('*')
        .single();
      if (error) {
        res.status(400).json({ error: 'تعذر فتح الوردية.' });
        return;
      }
      const { error: mvErr } = await supabase!.from('cash_movements').insert({
        shift_id: shiftRow.id,
        type: 'opening',
        amount: openingFloat,
        reference_number: shiftRow.shift_number,
        description: 'رصيد عهدة افتتاحية عند فتح الوردية',
        cashier_id: req.cashier!.id,
        cashier_name: req.cashier!.name,
      });
      if (mvErr) {
        console.error('[shift.open] cash movement error:', mvErr);
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[shift.open] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء فتح الوردية.' });
    }
  });

  app.post('/api/pos/shifts/:id/close', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_shift_control')) return;
    try {
      const shiftId = String(req.params.id);
      const countedCash = roundMoney(Math.max(0, Number(req.body?.countedCash)));
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
      const { data: shiftRow } = await supabase!
        .from('shifts')
        .select('*')
        .eq('id', shiftId)
        .eq('status', 'open')
        .maybeSingle();
      if (!shiftRow) {
        res.status(404).json({ error: 'لا توجد وردية مفتوحة لإغلاقها.' });
        return;
      }
      const expected = Number(shiftRow.expected_cash);
      const variance = calculateShiftVariance(expected, countedCash);
      await supabase!
        .from('shifts')
        .update({
          status: 'closed',
          closed_at: new Date().toISOString(),
          counted_cash: countedCash,
          variance,
          notes: notes || shiftRow.notes,
        })
        .eq('id', shiftId);
      await supabase!.from('cash_movements').insert({
        shift_id: shiftId,
        type: 'closing',
        amount: 0,
        reference_number: shiftRow.shift_number,
        description: `إغلاق الوردية — الفعلي: ${countedCash.toFixed(2)}، المتوقع: ${expected.toFixed(2)}، الفرق: ${variance.toFixed(2)}`,
        cashier_id: req.cashier!.id,
        cashier_name: req.cashier!.name,
      });
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[shift.close] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء إغلاق الوردية.' });
    }
  });

  // ---------- Cash Movements ----------
  app.post('/api/pos/cash-movements', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_cash_adjust')) return;
    try {
      const type = req.body?.type === 'cash_in' ? 'cash_in' : 'cash_out';
      const amount = roundMoney(Math.max(0, Number(req.body?.amount || 0)));
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      if (amount <= 0 || !description) {
        res.status(400).json({ error: 'يرجى إدخال مبلغ صحيح وبيان للحركة.' });
        return;
      }
      const { data: openShift } = await supabase!
        .from('shifts')
        .select('*')
        .eq('status', 'open')
        .maybeSingle();
      if (!openShift) {
        res.status(400).json({ error: 'يجب فتح وردية قبل تسجيل حركة نقدية.' });
        return;
      }
      const signed = type === 'cash_in' ? amount : -amount;
      await supabase!.from('cash_movements').insert({
        shift_id: openShift.id,
        type,
        amount: signed,
        reference_number: `${type === 'cash_in' ? 'IN' : 'EXP'}-${Date.now().toString().slice(-4)}`,
        description,
        cashier_id: req.cashier!.id,
        cashier_name: req.cashier!.name,
      });
      await supabase!
        .from('shifts')
        .update({ expected_cash: roundMoney(Number(openShift.expected_cash) + signed) })
        .eq('id', openShift.id);
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[cash-movements] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الحركة النقدية.' });
    }
  });

  // ---------- Sales Invoices (server-side deterministic recalculation) ----------
  app.post('/api/pos/invoices', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'tab_sales')) return;
    try {
      const { data: openShift } = await supabase!
        .from('shifts')
        .select('*')
        .eq('status', 'open')
        .maybeSingle();
      if (!openShift) {
        res.status(400).json({ error: 'لا توجد وردية مفتوحة.' });
        return;
      }

      const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];
      if (rawLines.length === 0) {
        res.status(400).json({ error: 'السلة فارغة.' });
        return;
      }

      const itemIds = rawLines.map((l: { itemId: string }) => String(l.itemId));
      const { data: dbItems } = await supabase!
        .from('items')
        .select('id, code, name, price')
        .in('id', itemIds);
      const itemMap = new Map((dbItems || []).map((i) => [String(i.id), i]));

      const verifiedLines: SalesInvoice['lines'] = [];
      for (const l of rawLines) {
        const found = itemMap.get(String(l.itemId));
        const qty = Math.max(0, Math.round(Number(l.quantity || 0)));
        if (!found || qty <= 0) continue;
        const unitPrice = Number(found.price);
        verifiedLines.push({
          itemId: String(found.id),
          code: String(found.code),
          name: String(found.name),
          unitPrice,
          quantity: qty,
          lineTotal: roundMoney(unitPrice * qty),
        });
      }
      if (verifiedLines.length === 0) {
        res.status(400).json({ error: 'لا توجد أصناف صالحة في الفاتورة.' });
        return;
      }

      const { data: settingsRow } = await supabase!
        .from('restaurant_settings')
        .select('vat_rate, service_rate')
        .limit(1)
        .maybeSingle();
      const vatRate = Number(settingsRow?.vat_rate ?? 14);
      const serviceRate = Number(settingsRow?.service_rate ?? 12);

      const discountType = req.body?.discountType === 'percent' ? 'percent' : 'fixed';
      const discountValue = req.permissions?.action_discount
        ? Math.max(0, Number(req.body?.discountValue || 0))
        : 0;
      const vatEnabled = Boolean(req.body?.vatEnabled);
      const serviceEnabled = Boolean(req.body?.serviceEnabled);
      const paymentMethod = ['cash', 'card', 'split'].includes(req.body?.paymentMethod)
        ? req.body.paymentMethod
        : 'cash';
      const orderType = ['dine_in', 'takeaway', 'delivery'].includes(req.body?.orderType)
        ? req.body.orderType
        : 'dine_in';

      const calc = calculateInvoiceTotals({
        lines: verifiedLines,
        discountType,
        discountValue,
        vatEnabled,
        vatRate,
        serviceEnabled,
        serviceRate,
        paymentMethod,
        cashPaidInput: Number(req.body?.cashPaidInput || 0),
        cardPaidInput: Number(req.body?.cardPaidInput || 0),
      });
      if (!calc.isPaymentSufficient) {
        res.status(400).json({ error: 'المبلغ المدفوع أقل من إجمالي الفاتورة.' });
        return;
      }

      const { data: invRow, error: invErr } = await supabase!
        .from('sales_invoices')
        .insert({
          shift_id: openShift.id,
          cashier_id: req.cashier!.id,
          cashier_name: req.cashier!.name,
          order_type: orderType,
          table_number: req.body?.tableNumber ? String(req.body.tableNumber).trim() : null,
          customer_name: req.body?.customerName ? String(req.body.customerName).trim() : null,
          subtotal: calc.subtotal,
          discount_type: discountType,
          discount_value: discountValue,
          discount_amount: calc.discountAmount,
          vat_enabled: vatEnabled,
          vat_rate: vatRate,
          vat_amount: calc.vatAmount,
          service_enabled: serviceEnabled,
          service_rate: serviceRate,
          service_amount: calc.serviceAmount,
          total: calc.total,
          payment_method: paymentMethod,
          cash_paid: calc.cashPaid,
          card_paid: calc.cardPaid,
          change_due: calc.changeDue,
          notes: req.body?.notes ? String(req.body.notes).trim() : null,
        })
        .select('*')
        .single();

      if (invErr || !invRow) {
        res.status(400).json({ error: 'تعذر حفظ فاتورة البيع.' });
        return;
      }

      const { error: linesErr } = await supabase!.from('sales_invoice_lines').insert(
        verifiedLines.map((l) => ({
          invoice_id: invRow.id,
          item_id: l.itemId,
          code: l.code,
          name: l.name,
          unit_price: l.unitPrice,
          quantity: l.quantity,
          line_total: l.lineTotal,
        }))
      );
      if (linesErr) {
        await supabase!.from('sales_invoices').delete().eq('id', invRow.id);
        res.status(400).json({ error: 'تعذر حفظ أصناف الفاتورة.' });
        return;
      }

      const cashAdded =
        paymentMethod === 'cash'
          ? calc.total
          : paymentMethod === 'split'
          ? roundMoney(Math.max(0, calc.total - calc.cardPaid))
          : 0;
      const cardAdded =
        paymentMethod === 'card' ? calc.total : paymentMethod === 'split' ? calc.cardPaid : 0;

      await supabase!
        .from('shifts')
        .update({
          total_sales: roundMoney(Number(openShift.total_sales) + calc.total),
          cash_sales: roundMoney(Number(openShift.cash_sales) + cashAdded),
          card_sales: roundMoney(Number(openShift.card_sales) + cardAdded),
          expected_cash: roundMoney(Number(openShift.expected_cash) + cashAdded),
          invoices_count: Number(openShift.invoices_count) + 1,
        })
        .eq('id', openShift.id);

      if (cashAdded > 0) {
        await supabase!.from('cash_movements').insert({
          shift_id: openShift.id,
          type: 'sale_cash',
          amount: cashAdded,
          reference_number: invRow.invoice_number,
          description:
            paymentMethod === 'split'
              ? `جزء نقدي من فاتورة دفع مقسم ${invRow.invoice_number}`
              : `تحصيل فاتورة بيع نقدي ${invRow.invoice_number}`,
          cashier_id: req.cashier!.id,
          cashier_name: req.cashier!.name,
        });
      }

      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      const createdInvoice = db.invoices.find((i) => i.id === String(invRow.id));
      res.json({ db, invoice: createdInvoice });
    } catch (err) {
      console.error('[invoices.create] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء إصدار الفاتورة.' });
    }
  });

  // ---------- Return Invoices (server-side proportional recalculation) ----------
  app.post('/api/pos/returns', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_create_return')) return;
    try {
      const { data: openShift } = await supabase!
        .from('shifts')
        .select('*')
        .eq('status', 'open')
        .maybeSingle();
      if (!openShift) {
        res.status(400).json({ error: 'يجب فتح وردية قبل تسجيل المرتجع.' });
        return;
      }

      const originalInvoiceId = String(req.body?.originalInvoiceId || '');
      const refundMethod = req.body?.refundMethod === 'card' ? 'card' : 'cash';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (!originalInvoiceId || !reason) {
        res.status(400).json({ error: 'رقم الفاتورة الأصلية وسبب المرتجع مطلوبان.' });
        return;
      }

      const dbBefore = await fetchFullDatabase(supabase!, req.cashier!.id);
      const orig = dbBefore.invoices.find((i) => i.id === originalInvoiceId);
      if (!orig) {
        res.status(404).json({ error: 'الفاتورة الأصلية غير موجودة.' });
        return;
      }

      const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];
      const validLines: ReturnLine[] = [];
      for (const l of rawLines) {
        const origLine = orig.lines.find((ol) => ol.itemId === String(l.itemId));
        const qty = Math.max(0, Math.round(Number(l.quantity || 0)));
        if (!origLine || qty <= 0) continue;
        const prevQty = dbBefore.returns
          .filter((r) => r.originalInvoiceId === orig.id)
          .reduce(
            (s, r) => s + (r.lines.find((rl) => rl.itemId === origLine.itemId)?.quantity || 0),
            0
          );
        const remaining = origLine.quantity - prevQty;
        if (qty > remaining) {
          res.status(400).json({ error: `الكمية المرتجعة للصنف "${origLine.name}" تتجاوز المتبقي (${remaining}).` });
          return;
        }
        validLines.push({
          itemId: origLine.itemId,
          code: origLine.code,
          name: origLine.name,
          unitPrice: origLine.unitPrice,
          soldQuantity: origLine.quantity,
          quantity: qty,
          lineTotal: roundMoney(origLine.unitPrice * qty),
        });
      }
      if (validLines.length === 0) {
        res.status(400).json({ error: 'حدد كمية مرتجع لصنف واحد على الأقل.' });
        return;
      }

      const calc = calculateReturnTotals(orig, validLines);
      const { data: retRow, error: retErr } = await supabase!
        .from('return_invoices')
        .insert({
          original_invoice_id: orig.id,
          original_invoice_number: orig.invoiceNumber,
          shift_id: openShift.id,
          cashier_id: req.cashier!.id,
          cashier_name: req.cashier!.name,
          subtotal: calc.subtotal,
          discount_refund: calc.discountRefund,
          vat_refund: calc.vatRefund,
          service_refund: calc.serviceRefund,
          total_refund: calc.totalRefund,
          refund_method: refundMethod,
          reason,
        })
        .select('*')
        .single();
      if (retErr || !retRow) {
        res.status(400).json({ error: 'تعذر حفظ فاتورة المرتجع.' });
        return;
      }

      const { error: retLinesErr } = await supabase!.from('return_invoice_lines').insert(
        validLines.map((l) => ({
          return_invoice_id: retRow.id,
          item_id: l.itemId,
          code: l.code,
          name: l.name,
          unit_price: l.unitPrice,
          sold_quantity: l.soldQuantity,
          quantity: l.quantity,
          line_total: l.lineTotal,
        }))
      );
      if (retLinesErr) {
        await supabase!.from('return_invoices').delete().eq('id', retRow.id);
        res.status(400).json({ error: 'تعذر حفظ أصناف المرتجع.' });
        return;
      }

      const cashOut = refundMethod === 'cash' ? calc.totalRefund : 0;
      await supabase!
        .from('shifts')
        .update({
          total_returns: roundMoney(Number(openShift.total_returns) + calc.totalRefund),
          cash_returns: roundMoney(Number(openShift.cash_returns) + cashOut),
          expected_cash: roundMoney(Number(openShift.expected_cash) - cashOut),
          returns_count: Number(openShift.returns_count) + 1,
        })
        .eq('id', openShift.id);

      if (cashOut > 0) {
        await supabase!.from('cash_movements').insert({
          shift_id: openShift.id,
          type: 'return_cash',
          amount: -cashOut,
          reference_number: retRow.return_number,
          description: `مرتجع نقدي للفاتورة ${orig.invoiceNumber}`,
          cashier_id: req.cashier!.id,
          cashier_name: req.cashier!.name,
        });
      }

      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      const returnInvoice = db.returns.find((r) => r.id === String(retRow.id));
      res.json({ db, returnInvoice });
    } catch (err) {
      console.error('[returns.create] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تسجيل المرتجع.' });
    }
  });

  // ---------- Cashiers ----------
  app.post('/api/pos/cashiers', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'tab_cashiers')) return;
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      const role: CashierRole = ['admin', 'supervisor', 'cashier'].includes(req.body?.role)
        ? req.body.role
        : 'cashier';
      const assignedShift = typeof req.body?.assignedShift === 'string' ? req.body.assignedShift.trim() : 'الكل';
      const active = req.body?.active !== false;
      if (!name || !username || !pin) {
        res.status(400).json({ error: 'جميع بيانات الكاشير الأساسية مطلوبة.' });
        return;
      }
      const pinHash = await hashPinForPostgres(pin);
      let insertErr: { code?: string; message?: string } | null = null;

      // Insert directly with bcrypt pin_hash (atomic, no extra RPC required)
      const directRes = await supabase!.from('cashiers').insert({
        name,
        username,
        pin_hash: pinHash,
        role,
        assigned_shift: assignedShift,
        active,
      });
      insertErr = directRes.error;

      // If table has no default sequence for code, compute next Cxx code and retry once
      if (insertErr && insertErr.code === '23502' && /code/i.test(insertErr.message || '')) {
        const { data: existingCodes } = await supabase!.from('cashiers').select('code');
        let maxNum = 0;
        for (const r of existingCodes || []) {
          const m = /(\d+)/.exec(String((r as { code?: string }).code || ''));
          if (m) maxNum = Math.max(maxNum, Number(m[1]));
        }
        const nextCode = `C${String(maxNum + 1).padStart(2, '0')}`;
        const retryRes = await supabase!.from('cashiers').insert({
          code: nextCode,
          name,
          username,
          pin_hash: pinHash,
          role,
          assigned_shift: assignedShift,
          active,
        });
        insertErr = retryRes.error;
      }

      if (insertErr) {
        console.error('[cashiers.create] error:', insertErr);
        res.status(400).json({
          error:
            insertErr.code === '23505'
              ? 'اسم المستخدم مستخدم بالفعل.'
              : 'تعذر إضافة الكاشير. تأكد من صحة البيانات.',
        });
        return;
      }

      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      const created = db.cashiers.find((c) => c.username.toLowerCase() === username.toLowerCase());
      res.json({ db, cashier: created });
    } catch (err) {
      console.error('[cashiers.create] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء إضافة الكاشير.' });
    }
  });

  app.put('/api/pos/cashiers/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'tab_cashiers')) return;
    try {
      const id = String(req.params.id);
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.name === 'string') {
        const trimmed = req.body.name.trim();
        if (!trimmed) {
          res.status(400).json({ error: 'اسم الكاشير مطلوب.' });
          return;
        }
        patch.name = trimmed;
      }
      if (typeof req.body?.username === 'string') {
        const trimmed = req.body.username.trim();
        if (!trimmed) {
          res.status(400).json({ error: 'اسم المستخدم مطلوب.' });
          return;
        }
        patch.username = trimmed;
      }
      if (['admin', 'supervisor', 'cashier'].includes(req.body?.role)) patch.role = req.body.role;
      if (typeof req.body?.assignedShift === 'string') patch.assigned_shift = req.body.assignedShift.trim();
      if (typeof req.body?.active === 'boolean') patch.active = req.body.active;

      if (typeof req.body?.pin === 'string' && req.body.pin.trim()) {
        patch.pin_hash = await hashPinForPostgres(req.body.pin.trim());
      }

      if (Object.keys(patch).length > 0) {
        const { error } = await supabase!.from('cashiers').update(patch).eq('id', id);
        if (error) {
          console.error('[cashiers.update] db error:', error);
          res.status(400).json({
            error:
              error.code === '23505'
                ? 'اسم المستخدم مستخدم بالفعل لحساب آخر.'
                : 'تعذر تحديث بيانات الكاشير.',
          });
          return;
        }
      }

      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[cashiers.update] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تحديث الكاشير.' });
    }
  });

  // ---------- Permissions ----------
  app.put('/api/pos/permissions/role', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'tab_permissions')) return;
    try {
      const role = req.body?.role as CashierRole;
      const key = req.body?.key as PermissionKey;
      const value = Boolean(req.body?.value);
      if (!['admin', 'supervisor', 'cashier'].includes(role) || !PERM_KEYS.includes(key)) {
        res.status(400).json({ error: 'صلاحية غير صالحة.' });
        return;
      }
      const { error } = await supabase!
        .from('role_permissions')
        .update({ [key]: value, updated_at: new Date().toISOString() })
        .eq('role', role);
      if (error) {
        res.status(400).json({ error: 'تعذر تحديث الصلاحية.' });
        return;
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[perms.role] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تحديث الصلاحية.' });
    }
  });

  app.put('/api/pos/permissions/cashier/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'tab_permissions')) return;
    try {
      const id = String(req.params.id);
      const { data: row } = await supabase!
        .from('cashiers')
        .select('custom_permissions')
        .eq('id', id)
        .maybeSingle();
      const current = (row?.custom_permissions || {}) as Record<string, boolean>;
      if (req.body?.reset === true) {
        const { error: resetErr } = await supabase!
          .from('cashiers')
          .update({ custom_permissions: {} })
          .eq('id', id);
        if (resetErr) {
          res.status(400).json({ error: 'تعذر إعادة ضبط صلاحيات الكاشير.' });
          return;
        }
      } else {
        const key = req.body?.key as PermissionKey;
        if (!PERM_KEYS.includes(key)) {
          res.status(400).json({ error: 'مفتاح صلاحية غير صالح.' });
          return;
        }
        const next = { ...current };
        if (req.body?.value === null || req.body?.value === undefined) delete next[key];
        else next[key] = Boolean(req.body.value);
        const { error: updErr } = await supabase!
          .from('cashiers')
          .update({ custom_permissions: next })
          .eq('id', id);
        if (updErr) {
          res.status(400).json({ error: 'تعذر تحديث صلاحيات الكاشير.' });
          return;
        }
      }
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[perms.cashier] error:', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تخصيص الصلاحية.' });
    }
  });

  // ---------- Backup log ----------
  app.post('/api/pos/backup-log', requireAuth, async (req: AuthedRequest, res) => {
    if (!checkPermission(req, res, 'action_backup')) return;
    try {
      await supabase!.from('backup_logs').insert({
        cashier_id: req.cashier!.id,
        notes: 'تصدير نسخة احتياطية JSON',
      });
      const db = await fetchFullDatabase(supabase!, req.cashier!.id);
      res.json({ db });
    } catch (err) {
      console.error('[backup-log] error:', err);
      res.status(500).json({ error: 'تعذر تسجيل النسخة الاحتياطية.' });
    }
  });

  // ---------- Vite Middleware (Dev) or Static Dist (Prod) ----------
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[server] Al-Radwan POS running on http://localhost:${PORT} (mode: ${
        isSupabaseConfigured ? 'supabase' : 'local'
      })`
    );
  });
}

startServer().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
