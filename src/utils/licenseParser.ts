export type LicenseSource = 'database' | 'file' | 'local';

export interface LicenseStatus {
  valid: boolean;
  expired: boolean;
  missing: boolean;
  invalidFormat: boolean;
  expiresAt: string | null; // YYYY-MM-DD
  startDate: string | null; // YYYY-MM-DD
  daysRemaining: number;
  licenseKey?: string;
  customerNote?: string;
  source?: LicenseSource;
  activatedAt?: string;
  activatedBy?: string;
  message: string;
}

export interface LicenseHistoryEntry {
  id: string;
  licenseKey: string;
  customerName?: string;
  startDate?: string;
  expiresAt: string;
  fileName?: string;
  active: boolean;
  activatedBy?: string;
  activatedAt: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatYmd(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function parseStrictDate(raw: string): { y: number; m: number; d: number } | null {
  const s = raw.trim();
  // YYYY-MM-DD or YYYY/MM/DD
  let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return { y, m, d };
    }
    return null;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (match) {
    const d = Number(match[1]);
    const m = Number(match[2]);
    const y = Number(match[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return { y, m, d };
    }
    return null;
  }

  return null;
}

function localDayStartMs(y: number, m: number, d: number): number {
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

export function maskLicenseKey(key: string | undefined): string | undefined {
  if (!key) return undefined;
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••';
  return `${trimmed.slice(0, 4)}-••••-${trimmed.slice(-4)}`;
}

export function buildRemainingMessage(expiresAt: string, daysRemaining: number): string {
  const remainingText =
    daysRemaining === 0
      ? 'ينتهي اليوم'
      : daysRemaining === 1
      ? 'متبقٍ يوم واحد'
      : daysRemaining === 2
      ? 'متبقٍ يومان'
      : daysRemaining <= 10
      ? `متبقٍ ${daysRemaining} أيام`
      : `متبقٍ ${daysRemaining} يوماً`;
  return `البرنامج مرخص وصالح حتى ${expiresAt} (${remainingText}).`;
}

export function evaluateLicenseDates(params: {
  expiresAt: string;
  startDate?: string | null;
  licenseKey?: string;
  customerNote?: string;
  source?: LicenseSource;
  activatedAt?: string;
  activatedBy?: string;
  now?: Date;
}): LicenseStatus {
  const now = params.now || new Date();
  const expiryDateObj = parseStrictDate(params.expiresAt);
  if (!expiryDateObj) {
    return {
      valid: false,
      expired: false,
      missing: false,
      invalidFormat: true,
      expiresAt: null,
      startDate: params.startDate || null,
      daysRemaining: 0,
      licenseKey: params.licenseKey,
      customerNote: params.customerNote,
      source: params.source,
      activatedAt: params.activatedAt,
      activatedBy: params.activatedBy,
      message: 'تاريخ انتهاء الصلاحية المسجل غير صحيح.',
    };
  }

  const startDateObj = params.startDate ? parseStrictDate(params.startDate) : null;
  const expiresAt = formatYmd(expiryDateObj.y, expiryDateObj.m, expiryDateObj.d);
  const startDate = startDateObj ? formatYmd(startDateObj.y, startDateObj.m, startDateObj.d) : null;

  const todayMs = localDayStartMs(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const expiryMs = localDayStartMs(expiryDateObj.y, expiryDateObj.m, expiryDateObj.d);
  const daysRemaining = Math.round((expiryMs - todayMs) / (24 * 60 * 60 * 1000));

  if (startDateObj) {
    const startMs = localDayStartMs(startDateObj.y, startDateObj.m, startDateObj.d);
    if (todayMs < startMs) {
      return {
        valid: false,
        expired: false,
        missing: false,
        invalidFormat: false,
        expiresAt,
        startDate,
        daysRemaining,
        licenseKey: params.licenseKey,
        customerNote: params.customerNote,
        source: params.source,
        activatedAt: params.activatedAt,
        activatedBy: params.activatedBy,
        message: `فترة صلاحية البرنامج لم تبدأ بعد. تاريخ البدء المحدد: ${startDate}.`,
      };
    }
  }

  if (daysRemaining < 0) {
    return {
      valid: false,
      expired: true,
      missing: false,
      invalidFormat: false,
      expiresAt,
      startDate,
      daysRemaining,
      licenseKey: params.licenseKey,
      customerNote: params.customerNote,
      source: params.source,
      activatedAt: params.activatedAt,
      activatedBy: params.activatedBy,
      message: `انتهت فترة صلاحية البرنامج بتاريخ ${expiresAt}. يرجى رفع ملف ترخيص جديد للمتابعة.`,
    };
  }

  return {
    valid: true,
    expired: false,
    missing: false,
    invalidFormat: false,
    expiresAt,
    startDate,
    daysRemaining,
    licenseKey: params.licenseKey,
    customerNote: params.customerNote,
    source: params.source,
    activatedAt: params.activatedAt,
    activatedBy: params.activatedBy,
    message: buildRemainingMessage(expiresAt, daysRemaining),
  };
}

export function parseLicenseText(
  rawContent: string | null | undefined,
  now = new Date(),
  source: LicenseSource = 'file'
): LicenseStatus {
  if (rawContent === null || rawContent === undefined) {
    return {
      valid: false,
      expired: false,
      missing: true,
      invalidFormat: false,
      expiresAt: null,
      startDate: null,
      daysRemaining: 0,
      source,
      message: 'ملف الصلاحية (license.txt) غير موجود داخل مجلد البرنامج.',
    };
  }

  // Strip UTF-8 BOM (common when edited with Windows Notepad)
  const cleaned = rawContent.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith(';') && !line.startsWith('//'));

  if (lines.length === 0) {
    return {
      valid: false,
      expired: false,
      missing: false,
      invalidFormat: true,
      expiresAt: null,
      startDate: null,
      daysRemaining: 0,
      source,
      message: 'ملف الترخيص فارغ. يرجى إضافة مفتاح الترخيص وتاريخ الانتهاء بصيغة YYYY-MM-DD.',
    };
  }

  let expiresRaw: string | null = null;
  let startRaw: string | null = null;
  let daysRaw: string | null = null;
  let licenseKey: string | undefined;
  let customerNote: string | undefined;
  let fallbackDateLine: string | null = null;

  for (const line of lines) {
    const kvMatch = /^([^=:]+)\s*[=:]\s*(.+)$/.exec(line);
    if (kvMatch) {
      const key = kvMatch[1].trim().toUpperCase();
      const val = kvMatch[2].trim();
      if (['KEY', 'LICENSE_KEY', 'LICENSE', 'CODE', 'TOKEN', 'المفتاح', 'مفتاح_الترخيص'].includes(key)) {
        licenseKey = val.slice(0, 160);
      } else if (['EXPIRES', 'EXPIRY', 'EXPIRY_DATE', 'EXPIRATION', 'END_DATE', 'تاريخ_الانتهاء'].includes(key)) {
        expiresRaw = val;
      } else if (['START', 'START_DATE', 'تاريخ_البداية'].includes(key)) {
        startRaw = val;
      } else if (['DAYS', 'VALID_DAYS', 'مدة_الايام', 'الايام'].includes(key)) {
        daysRaw = val;
      } else if (['CLIENT', 'NOTE', 'LICENSEE', 'اسم_العميل', 'العميل'].includes(key)) {
        customerNote = val.slice(0, 120);
      }
      continue;
    }

    if (!fallbackDateLine && parseStrictDate(line)) {
      fallbackDateLine = line;
    }
  }

  let startDateObj: { y: number; m: number; d: number } | null = null;
  let expiryDateObj: { y: number; m: number; d: number } | null = null;

  if (startRaw) {
    startDateObj = parseStrictDate(startRaw);
    if (!startDateObj) {
      return {
        valid: false,
        expired: false,
        missing: false,
        invalidFormat: true,
        expiresAt: null,
        startDate: null,
        daysRemaining: 0,
        licenseKey,
        customerNote,
        source,
        message: 'تاريخ البداية داخل ملف الترخيص غير صحيح. استخدم الصيغة YYYY-MM-DD.',
      };
    }
  }

  if (expiresRaw) {
    expiryDateObj = parseStrictDate(expiresRaw);
  } else if (startDateObj && daysRaw) {
    const days = Number(daysRaw);
    if (Number.isInteger(days) && days > 0 && days <= 36500) {
      const dt = new Date(startDateObj.y, startDateObj.m - 1, startDateObj.d);
      dt.setDate(dt.getDate() + days);
      expiryDateObj = {
        y: dt.getFullYear(),
        m: dt.getMonth() + 1,
        d: dt.getDate(),
      };
    }
  } else if (fallbackDateLine) {
    expiryDateObj = parseStrictDate(fallbackDateLine);
  }

  if (!expiryDateObj) {
    return {
      valid: false,
      expired: false,
      missing: false,
      invalidFormat: true,
      expiresAt: null,
      startDate: startDateObj ? formatYmd(startDateObj.y, startDateObj.m, startDateObj.d) : null,
      daysRemaining: 0,
      licenseKey,
      customerNote,
      source,
      message:
        'تعذر قراءة تاريخ انتهاء الصلاحية من ملف الترخيص. يرجى كتابة التاريخ بصيغة EXPIRES=YYYY-MM-DD.',
    };
  }

  return evaluateLicenseDates({
    expiresAt: formatYmd(expiryDateObj.y, expiryDateObj.m, expiryDateObj.d),
    startDate: startDateObj ? formatYmd(startDateObj.y, startDateObj.m, startDateObj.d) : null,
    licenseKey,
    customerNote,
    source,
    now,
  });
}

export function buildSampleLicenseContent(restaurantName: string): string {
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const exp = formatYmd(nextYear.getFullYear(), nextYear.getMonth() + 1, nextYear.getDate());
  return [
    '# ملف ترخيص برنامج كاشير الرضوان للمطاعم',
    `CLIENT=${restaurantName}`,
    'KEY=RDWN-2027-ALRD-9482',
    `EXPIRES=${exp}`,
    '',
  ].join('\r\n');
}
