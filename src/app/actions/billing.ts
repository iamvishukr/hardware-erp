"use server";

import { revalidatePath } from "next/cache";
import { actionUser } from "@/lib/auth";
import { q, tx, type Tx } from "@/lib/db";
import { getSettings, variantLabel } from "@/lib/data";
import { fyOf, r2, r3, todayISO } from "@/lib/format";
import { calcLine, calcTotals } from "@/lib/gst";

export type LineInput = {
  variant_id: number;
  qty: number;
  unit: string;
  rate: number;
  discount_pct: number;
};

export type InvoiceInput = {
  date: string;
  party_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_gstin: string;
  place_of_supply: string;
  location_id: number;
  inclusive: boolean;
  payment_mode: "cash" | "upi" | "card" | "bank";
  paid: number;
  notes: string;
  /** When set and no party is picked, save the walk-in name as a new party of this kind. */
  new_party_kind?: "customer" | "contractor" | null;
  lines: LineInput[];
};

export type PurchaseInput = {
  supplier_id: number;
  bill_no: string;
  date: string;
  location_id: number;
  inclusive: boolean;
  payment_mode: "cash" | "upi" | "card" | "bank";
  paid: number;
  notes: string;
  lines: LineInput[];
};

export type ActionResult = { ok: true; id: number } | { ok: false; error: string };

type VRow = {
  id: number;
  item_name: string;
  variant_name: string;
  hsn: string | null;
  gst_rate: number;
  unit: string;
  alt_unit: string | null;
  alt_factor: number | null;
  purchase_price: number;
};

async function loadVariants(t: Tx, ids: number[]): Promise<Map<number, VRow>> {
  const rows = await t.q<VRow>(
    `SELECT v.id, i.name AS item_name, v.name AS variant_name, i.hsn, i.gst_rate, i.unit, i.alt_unit, i.alt_factor,
            v.purchase_price
       FROM variants v JOIN items i ON i.id = v.item_id WHERE v.id = ANY($1::int[])`,
    [ids],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

/** Validate lines and convert each to base-unit quantity with server-side tax maths. */
function prepareLines(lines: LineInput[], vmap: Map<number, VRow>, inclusive: boolean) {
  if (!lines.length) throw new Error("Add at least one item.");
  return lines.map((l, i) => {
    const v = vmap.get(Number(l.variant_id));
    if (!v) throw new Error(`Line ${i + 1}: item not found.`);
    const qty = r3(Number(l.qty));
    if (!(qty > 0)) throw new Error(`Line ${i + 1}: quantity must be more than 0.`);
    const rate = r2(Number(l.rate));
    if (!(rate >= 0)) throw new Error(`Line ${i + 1}: rate is not valid.`);
    let factor = 1;
    if (l.unit === v.unit) factor = 1;
    else if (v.alt_unit && l.unit === v.alt_unit && v.alt_factor) factor = Number(v.alt_factor);
    else throw new Error(`Line ${i + 1}: unit "${l.unit}" is not set up for this item.`);
    const discount = Math.min(Math.max(Number(l.discount_pct) || 0, 0), 100);
    const c = calcLine({ qty, rate, discountPct: discount, gstRate: v.gst_rate }, inclusive);
    return {
      v,
      qty,
      unit: l.unit,
      base_qty: r3(qty * factor),
      rate,
      discount,
      gst_rate: Number(v.gst_rate),
      ...c,
      description: variantLabel(v),
    };
  });
}

async function nextInvoiceNumber(t: Tx, prefix: string, date: string): Promise<string> {
  const fy = fyOf(date);
  const row = await t.q1<{ value: number }>(
    `INSERT INTO counters (key, value) VALUES ($1, 1)
     ON CONFLICT (key) DO UPDATE SET value = counters.value + 1 RETURNING value`,
    [`INV:${fy}`],
  );
  return `${prefix}/${fy}/${String(row!.value).padStart(4, "0")}`;
}

export async function createInvoice(input: InvoiceInput): Promise<ActionResult> {
  try {
    const user = await actionUser();
    const settings = await getSettings();
    if (!settings) throw new Error("Shop settings missing.");
    // Only the owner can back-date a bill.
    const date = user.role === "owner" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayISO();
    const pos = input.place_of_supply || settings.state_code;
    const interState = pos !== settings.state_code;

    const id = await tx(async (t) => {
      const vmap = await loadVariants(t, input.lines.map((l) => Number(l.variant_id)));
      const lines = prepareLines(input.lines, vmap, input.inclusive);
      const totals = calcTotals(
        lines.map((l) => ({ qty: l.qty, rate: l.rate, discountPct: l.discount, gstRate: l.gst_rate })),
        input.inclusive,
        interState,
      );
      const paid = r2(Math.min(Math.max(Number(input.paid) || 0, 0), totals.total));
      const due = r2(totals.total - paid);

      let partyId: number | null = input.party_id ? Number(input.party_id) : null;
      if (partyId) {
        const p = await t.q1("SELECT id FROM parties WHERE id = $1", [partyId]);
        if (!p) throw new Error("Customer not found.");
      } else if (input.new_party_kind && input.customer_name.trim()) {
        const gstin = input.customer_gstin.trim().toUpperCase();
        const p = await t.q1<{ id: number }>(
          `INSERT INTO parties (kind, name, phone, gstin, state_code, price_tier)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [input.new_party_kind, input.customer_name.trim(), input.customer_phone.replace(/[^\d+]/g, "") || null,
            gstin || null, pos, input.new_party_kind === "contractor" ? "contractor" : "retail"],
        );
        partyId = p!.id;
      }
      if (due > 0 && !partyId) {
        throw new Error("Udhaar (credit) needs a customer name. Pick a saved party or tick 'Save as new party'.");
      }

      const number = await nextInvoiceNumber(t, settings.invoice_prefix, date);
      const mode = paid > 0 ? input.payment_mode : "credit";
      const inv = await t.q1<{ id: number }>(
        `INSERT INTO invoices (number, date, party_id, customer_name, customer_phone, customer_gstin, place_of_supply,
                               location_id, inclusive, taxable, cgst, sgst, igst, round_off, total, paid, payment_mode,
                               notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
        [number, date, partyId, input.customer_name.trim() || null, input.customer_phone.trim() || null,
          input.customer_gstin.trim().toUpperCase() || null, pos, input.location_id, input.inclusive,
          totals.taxable, totals.cgst, totals.sgst, totals.igst, totals.roundOff, totals.total, paid, mode,
          input.notes.trim() || null, user.id],
      );
      const invId = inv!.id;
      for (const l of lines) {
        const cost = r2(l.base_qty * Number(l.v.purchase_price || 0));
        await t.q(
          `INSERT INTO invoice_lines (invoice_id, variant_id, description, hsn, qty, unit, base_qty, rate, discount_pct,
                                      gst_rate, taxable, tax, amount, cost)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [invId, l.v.id, l.description, l.v.hsn, l.qty, l.unit, l.base_qty, l.rate, l.discount, l.gst_rate,
            l.taxable, l.tax, l.amount, cost],
        );
        await t.q(
          `INSERT INTO stock_moves (variant_id, location_id, qty, kind, ref_type, ref_id, rate, created_by)
           VALUES ($1,$2,$3,'sale','invoice',$4,$5,$6)`,
          [l.v.id, input.location_id, -l.base_qty, invId, l.rate, user.id],
        );
      }
      if (partyId) {
        await t.q(
          `INSERT INTO party_ledger (party_id, date, kind, amount, ref_type, ref_id, created_by)
           VALUES ($1,$2,'invoice',$3,'invoice',$4,$5)`,
          [partyId, date, totals.total, invId, user.id],
        );
        if (paid > 0) {
          await t.q(
            `INSERT INTO party_ledger (party_id, date, kind, amount, mode, ref_type, ref_id, note, created_by)
             VALUES ($1,$2,'payment_in',$3,$4,'invoice',$5,'Paid at counter',$6)`,
            [partyId, date, -paid, input.payment_mode, invId, user.id],
          );
        }
      }
      return invId;
    });
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function cancelInvoice(id: number): Promise<ActionResult> {
  try {
    const user = await actionUser(true);
    await tx(async (t) => {
      const inv = await t.q1<{ id: number; status: string; party_id: number | null; total: number; paid: number;
        location_id: number; number: string; payment_mode: string }>(
        "SELECT * FROM invoices WHERE id = $1 FOR UPDATE",
        [id],
      );
      if (!inv) throw new Error("Bill not found.");
      if (inv.status === "cancelled") throw new Error("This bill is already cancelled.");
      await t.q("UPDATE invoices SET status = 'cancelled' WHERE id = $1", [id]);
      const lines = await t.q<{ variant_id: number; base_qty: number }>(
        "SELECT variant_id, base_qty FROM invoice_lines WHERE invoice_id = $1",
        [id],
      );
      for (const l of lines) {
        await t.q(
          `INSERT INTO stock_moves (variant_id, location_id, qty, kind, ref_type, ref_id, note, created_by)
           VALUES ($1,$2,$3,'cancel','invoice',$4,$5,$6)`,
          [l.variant_id, inv.location_id, l.base_qty, id, `Cancelled ${inv.number}`, user.id],
        );
      }
      if (inv.party_id) {
        const today = todayISO();
        await t.q(
          `INSERT INTO party_ledger (party_id, date, kind, amount, ref_type, ref_id, note, created_by)
           VALUES ($1,$2,'invoice_cancel',$3,'invoice',$4,'Bill cancelled',$5)`,
          [inv.party_id, today, -inv.total, id, user.id],
        );
        if (inv.paid > 0) {
          await t.q(
            `INSERT INTO party_ledger (party_id, date, kind, amount, mode, ref_type, ref_id, note, created_by)
             VALUES ($1,$2,'refund',$3,$4,'invoice',$5,'Refund on cancelled bill',$6)`,
            [inv.party_id, today, inv.paid, inv.payment_mode, id, user.id],
          );
        }
      }
    });
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function createPurchase(input: PurchaseInput): Promise<ActionResult> {
  try {
    const user = await actionUser(true);
    const settings = await getSettings();
    if (!settings) throw new Error("Shop settings missing.");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayISO();

    const id = await tx(async (t) => {
      const supplier = await t.q1<{ id: number; state_code: string | null }>(
        "SELECT id, state_code FROM parties WHERE id = $1 AND kind = 'supplier'",
        [Number(input.supplier_id)],
      );
      if (!supplier) throw new Error("Choose a supplier.");
      const interState = Boolean(supplier.state_code && supplier.state_code !== settings.state_code);
      const vmap = await loadVariants(t, input.lines.map((l) => Number(l.variant_id)));
      const lines = prepareLines(input.lines, vmap, input.inclusive);
      const totals = calcTotals(
        lines.map((l) => ({ qty: l.qty, rate: l.rate, discountPct: l.discount, gstRate: l.gst_rate })),
        input.inclusive,
        interState,
      );
      const paid = r2(Math.min(Math.max(Number(input.paid) || 0, 0), totals.total));
      const pu = await t.q1<{ id: number }>(
        `INSERT INTO purchases (supplier_id, bill_no, date, location_id, taxable, cgst, sgst, igst, round_off, total, paid,
                                payment_mode, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [supplier.id, input.bill_no.trim() || null, date, input.location_id, totals.taxable, totals.cgst, totals.sgst,
          totals.igst, totals.roundOff, totals.total, paid, paid > 0 ? input.payment_mode : null,
          input.notes.trim() || null, user.id],
      );
      const puId = pu!.id;
      for (const l of lines) {
        await t.q(
          `INSERT INTO purchase_lines (purchase_id, variant_id, description, hsn, qty, unit, base_qty, rate, gst_rate,
                                       taxable, tax, amount)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [puId, l.v.id, l.description, l.v.hsn, l.qty, l.unit, l.base_qty, l.rate, l.gst_rate, l.taxable, l.tax, l.amount],
        );
        const costPerBase = l.base_qty > 0 ? r2(l.taxable / l.base_qty) : 0;
        await t.q(
          `INSERT INTO stock_moves (variant_id, location_id, qty, kind, ref_type, ref_id, rate, created_by)
           VALUES ($1,$2,$3,'purchase','purchase',$4,$5,$6)`,
          [l.v.id, input.location_id, l.base_qty, puId, costPerBase, user.id],
        );
        if (costPerBase > 0) {
          await t.q("UPDATE variants SET purchase_price = $2 WHERE id = $1", [l.v.id, costPerBase]);
        }
      }
      await t.q(
        `INSERT INTO party_ledger (party_id, date, kind, amount, ref_type, ref_id, created_by)
         VALUES ($1,$2,'purchase',$3,'purchase',$4,$5)`,
        [supplier.id, date, -totals.total, puId, user.id],
      );
      if (paid > 0) {
        await t.q(
          `INSERT INTO party_ledger (party_id, date, kind, amount, mode, ref_type, ref_id, note, created_by)
           VALUES ($1,$2,'payment_out',$3,$4,'purchase',$5,'Paid with bill',$6)`,
          [supplier.id, date, paid, input.payment_mode, puId, user.id],
        );
      }
      return puId;
    });
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Used by the bill screen to warn before going over a credit limit. */
export async function partyBalance(partyId: number): Promise<number> {
  await actionUser();
  const rows = await q<{ bal: number }>(
    "SELECT COALESCE(SUM(amount), 0) AS bal FROM party_ledger WHERE party_id = $1",
    [partyId],
  );
  return rows[0]?.bal ?? 0;
}
