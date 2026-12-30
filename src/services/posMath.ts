import type {
  DiscountType,
  InvoiceLine,
  PaymentMethod,
  ReturnLine,
  SalesInvoice,
} from '../types/pos';

/**
 * Deterministic currency rounding to 2 decimal places using integer piastres/halalas.
 */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calcLineTotal(unitPrice: number, quantity: number): number {
  const unitCents = Math.round(unitPrice * 100);
  const qty = Math.max(0, Math.round(quantity));
  return roundMoney((unitCents * qty) / 100);
}

export interface InvoiceCalculationInput {
  lines: InvoiceLine[];
  discountType: DiscountType;
  discountValue: number;
  vatEnabled: boolean;
  vatRate: number;
  serviceEnabled: boolean;
  serviceRate: number;
  paymentMethod: PaymentMethod;
  cashPaidInput: number;
  cardPaidInput: number;
}

export interface InvoiceCalculationResult {
  subtotal: number;
  discountAmount: number;
  taxableBase: number;
  serviceAmount: number;
  vatAmount: number;
  total: number;
  cashPaid: number;
  cardPaid: number;
  changeDue: number;
  remainingBalance: number;
  isPaymentSufficient: boolean;
}

export function calculateInvoiceTotals(
  input: InvoiceCalculationInput
): InvoiceCalculationResult {
  const subtotalCents = input.lines.reduce(
    (sum, line) => sum + Math.round(line.unitPrice * 100) * Math.max(0, Math.round(line.quantity)),
    0
  );
  const subtotal = roundMoney(subtotalCents / 100);

  let discountAmount = 0;
  const rawDiscount = Math.max(0, Number.isFinite(input.discountValue) ? input.discountValue : 0);
  if (input.discountType === 'percent') {
    const clampedPct = Math.min(100, rawDiscount);
    discountAmount = roundMoney((subtotalCents * clampedPct) / 10000);
  } else {
    discountAmount = roundMoney(Math.min(subtotal, rawDiscount));
  }

  const taxableBase = roundMoney(Math.max(0, subtotal - discountAmount));
  const serviceAmount = input.serviceEnabled
    ? roundMoney(taxableBase * (input.serviceRate / 100))
    : 0;
  const vatAmount = input.vatEnabled
    ? roundMoney((taxableBase + serviceAmount) * (input.vatRate / 100))
    : 0;
  const total = roundMoney(taxableBase + serviceAmount + vatAmount);

  let cashPaid = 0;
  let cardPaid = 0;
  let changeDue = 0;
  let remainingBalance = 0;

  if (input.paymentMethod === 'cash') {
    cashPaid = roundMoney(Math.max(0, input.cashPaidInput));
    changeDue = cashPaid >= total ? roundMoney(cashPaid - total) : 0;
    remainingBalance = cashPaid < total ? roundMoney(total - cashPaid) : 0;
  } else if (input.paymentMethod === 'card') {
    cardPaid = total;
    cashPaid = 0;
    changeDue = 0;
    remainingBalance = 0;
  } else {
    cashPaid = roundMoney(Math.max(0, input.cashPaidInput));
    cardPaid = roundMoney(Math.max(0, input.cardPaidInput));
    const combined = roundMoney(cashPaid + cardPaid);
    if (combined >= total) {
      changeDue = roundMoney(combined - total);
      remainingBalance = 0;
    } else {
      changeDue = 0;
      remainingBalance = roundMoney(total - combined);
    }
  }

  const isPaymentSufficient = total > 0 && remainingBalance <= 0.009;

  return {
    subtotal,
    discountAmount,
    taxableBase,
    serviceAmount,
    vatAmount,
    total,
    cashPaid,
    cardPaid,
    changeDue,
    remainingBalance,
    isPaymentSufficient,
  };
}

export interface ReturnCalculationResult {
  subtotal: number;
  discountRefund: number;
  serviceRefund: number;
  vatRefund: number;
  totalRefund: number;
}

/**
 * Deterministic proportional refund calculation linked to the original invoice.
 */
export function calculateReturnTotals(
  originalInvoice: SalesInvoice,
  lines: ReturnLine[]
): ReturnCalculationResult {
  const subtotal = roundMoney(
    lines.reduce((sum, l) => sum + calcLineTotal(l.unitPrice, l.quantity), 0)
  );
  if (subtotal <= 0 || originalInvoice.subtotal <= 0) {
    return {
      subtotal: 0,
      discountRefund: 0,
      serviceRefund: 0,
      vatRefund: 0,
      totalRefund: 0,
    };
  }

  const ratio = Math.min(1, subtotal / originalInvoice.subtotal);
  const discountRefund = roundMoney(originalInvoice.discountAmount * ratio);
  const taxableRefund = roundMoney(Math.max(0, subtotal - discountRefund));
  const serviceRefund = originalInvoice.serviceEnabled
    ? roundMoney(taxableRefund * (originalInvoice.serviceRate / 100))
    : 0;
  const vatRefund = originalInvoice.vatEnabled
    ? roundMoney((taxableRefund + serviceRefund) * (originalInvoice.vatRate / 100))
    : 0;
  const totalRefund = roundMoney(taxableRefund + serviceRefund + vatRefund);

  return {
    subtotal,
    discountRefund,
    serviceRefund,
    vatRefund,
    totalRefund,
  };
}

export function calculateShiftVariance(expectedCash: number, countedCash: number): number {
  return roundMoney(countedCash - expectedCash);
}
