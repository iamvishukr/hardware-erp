import { r2 } from "./format";

export const GST_RATES = [0, 5, 18, 40] as const;

export type CalcLineInput = {
  qty: number;
  rate: number;
  discountPct: number;
  gstRate: number;
};

export type CalcLine = {
  gross: number;
  taxable: number;
  tax: number;
  amount: number;
};

/**
 * Calculate one bill line.
 * inclusive = the rate already includes GST (common for retail counter prices).
 */
export function calcLine(l: CalcLineInput, inclusive: boolean): CalcLine {
  const qty = Number(l.qty) || 0;
  const rate = Number(l.rate) || 0;
  const disc = Math.min(Math.max(Number(l.discountPct) || 0, 0), 100);
  const g = Number(l.gstRate) || 0;
  const gross = r2(qty * rate * (1 - disc / 100));
  let taxable: number;
  let tax: number;
  if (inclusive) {
    taxable = r2(gross / (1 + g / 100));
    tax = r2(gross - taxable);
  } else {
    taxable = gross;
    tax = r2((gross * g) / 100);
  }
  return { gross, taxable, tax, amount: r2(taxable + tax) };
}

export type Totals = {
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  byRate: { rate: number; taxable: number; tax: number }[];
};

export function calcTotals(
  lines: CalcLineInput[],
  inclusive: boolean,
  interState: boolean,
): Totals {
  const byRate = new Map<number, { taxable: number; tax: number }>();
  let taxable = 0;
  let tax = 0;
  for (const l of lines) {
    const c = calcLine(l, inclusive);
    taxable += c.taxable;
    tax += c.tax;
    const k = Number(l.gstRate) || 0;
    const cur = byRate.get(k) ?? { taxable: 0, tax: 0 };
    cur.taxable = r2(cur.taxable + c.taxable);
    cur.tax = r2(cur.tax + c.tax);
    byRate.set(k, cur);
  }
  taxable = r2(taxable);
  tax = r2(tax);
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (interState) {
    igst = tax;
  } else {
    cgst = r2(tax / 2);
    sgst = r2(tax - cgst);
  }
  const exact = r2(taxable + tax);
  const total = Math.round(exact);
  return {
    taxable,
    tax,
    cgst,
    sgst,
    igst,
    roundOff: r2(total - exact),
    total,
    byRate: [...byRate.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([rate, v]) => ({ rate, ...v })),
  };
}
