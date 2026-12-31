export interface LicenseStatus {
  valid: boolean;
  expired: boolean;
  missing: boolean;
  invalidFormat: boolean;
  expiresAt: string | null; // YYYY-MM-DD
  startDate: string | null; // YYYY-MM-DD
  daysRemaining: number;
  customerNote?: string;
  message: string;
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

export function parseLicenseText(rawContent: string | null | undefined, now = new Date()): LicenseStatus {
  if (rawContent === null || rawContent === undefined) {
    return {
      valid: false,
      expired: false,
      missing: true,
      invalidFormat: false,
      expiresAt: null,
      startDate: null,
      daysRemaining: 0,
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
      message: 'ملف الصلاحية (license.txt) فارغ. يرجى تحديد تاريخ الانتهاء بصيغة YYYY-MM-DD.',
    };
  }

  let expiresRaw: string | null = null;
  let startRaw: string | null = null;
  let daysRaw: string | null = null;
  let customerNote: string | undefined;
  let fallbackDateLine: string | null = null;

  for (const line of lines) {
    const kvMatch = /^([^=:]+)\s*[=:]\s*(.+)$/.exec(line);
    if (kvMatch) {
      const key = kvMatch[1].trim().toUpperCase();
      const val = kvMatch[2].trim();
      if (['EXPIRES', 'EXPIRY', 'EXPIRY_DATE', 'EXPIRATION', 'END_DATE', 'تاريخ_الانتهاء'].includes(key)) {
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
        customerNote,
        message: 'تاريخ البداية داخل ملف الصلاحية غير صحيح. استخدم الصيغة YYYY-MM-DD.',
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
      customerNote,
      message:
        'تعذر قراءة تاريخ انتهاء الصلاحية من ملف license.txt. يرجى كتابة التاريخ بصيغة EXPIRES=YYYY-MM-DD.',
    };
  }

  const expiresAt = formatYmd(expiryDateObj.y, expiryDateObj.m, expiryDateObj.d);
  const startDate = startDateObj ? formatYmd(startDateObj.y, startDateObj.m, startDateObj.d) : null;

  const todayMs = localDayStartMs(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const expiryMs = localDayStartMs(expiryDateObj.y, expiryDateObj.m, expiryDateObj.d);
  const daysRemaining = Math.round((expiryMs - todayMs) / (24 * 60 * 60 * 1000));

  // Optional start date guard: if START is in the future, reject as not started yet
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
        customerNote,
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
      customerNote,
      message: `انتهت فترة صلاحية البرنامج بتاريخ ${expiresAt}. يرجى تجديد ملف الصلاحية (license.txt) للمتابعة.`,
    };
  }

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

  return {
    valid: true,
    expired: false,
    missing: false,
    invalidFormat: false,
    expiresAt,
    startDate,
    daysRemaining,
    customerNote,
    message: `البرنامج مرخص وصالح حتى ${expiresAt} (${remainingText}).`,
  };
}
