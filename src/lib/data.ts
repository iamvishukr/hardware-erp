import { q, q1 } from "./db";

export type Settings = {
  shop_name: string;
  address: string | null;
  phone: string | null;
  gstin: string | null;
  state_code: string;
  upi_id: string | null;
  invoice_prefix: string;
  terms: string | null;
};

export type Location = { id: number; name: string };

export type PickerVariant = {
  id: number;
  item_id: number;
  item_name: string;
  variant_name: string;
  sku: string | null;
  brand: string | null;
  category: string | null;
  hsn: string | null;
  gst_rate: number;
  unit: string;
  alt_unit: string | null;
  alt_factor: number | null;
  sale_price: number;
  contractor_price: number | null;
  purchase_price: number;
  reorder_level: number;
  rack: string | null;
  stock: Record<string, number>;
  total: number;
  sold: number;
};

export type Party = {
  id: number;
  kind: "customer" | "contractor" | "supplier";
  name: string;
  phone: string | null;
  gstin: string | null;
  state_code: string | null;
  address: string | null;
  credit_limit: number;
  price_tier: "retail" | "contractor";
  balance: number;
  last_entry: string | null;
};

export async function getSettings(): Promise<Settings | null> {
  return q1<Settings>("SELECT * FROM settings WHERE id = 1");
}

export async function userCount(): Promise<number> {
  const r = await q1<{ n: number }>("SELECT COUNT(*)::int AS n FROM users");
  return r?.n ?? 0;
}

export async function listLocations(): Promise<Location[]> {
  return q<Location>("SELECT id, name FROM locations ORDER BY id");
}

export function variantLabel(v: { item_name: string; variant_name?: string | null }): string {
  return v.variant_name ? `${v.item_name} ${v.variant_name}` : v.item_name;
}

export async function listPickerVariants(includeInactive = false): Promise<PickerVariant[]> {
  return q<PickerVariant>(
    `SELECT v.id, v.item_id, i.name AS item_name, v.name AS variant_name, v.sku, i.brand, i.category,
            i.hsn, i.gst_rate, i.unit, i.alt_unit, i.alt_factor, v.sale_price, v.contractor_price,
            v.purchase_price, v.reorder_level, v.rack,
            COALESCE(s.stock, '{}'::json) AS stock, COALESCE(s.total, 0) AS total, COALESCE(sl.sold, 0) AS sold
       FROM variants v
       JOIN items i ON i.id = v.item_id
       LEFT JOIN (SELECT variant_id, COUNT(*)::int AS sold FROM invoice_lines GROUP BY 1) sl ON sl.variant_id = v.id
       LEFT JOIN (
         SELECT variant_id, json_object_agg(location_id, qty) AS stock, SUM(qty) AS total
           FROM (SELECT variant_id, location_id, SUM(qty) AS qty FROM stock_moves GROUP BY 1, 2) x
          GROUP BY variant_id
       ) s ON s.variant_id = v.id
      WHERE ($1::boolean OR (v.active AND i.active))
      ORDER BY i.name, v.id`,
    [includeInactive],
  );
}

export async function listParties(kind?: string): Promise<Party[]> {
  return q<Party>(
    `SELECT p.*, COALESCE(SUM(l.amount), 0) AS balance, MAX(l.date)::text AS last_entry
       FROM parties p
       LEFT JOIN party_ledger l ON l.party_id = p.id
      WHERE ($1::text IS NULL OR p.kind = $1)
      GROUP BY p.id
      ORDER BY p.name`,
    [kind ?? null],
  );
}

export async function getParty(id: number): Promise<Party | null> {
  return q1<Party>(
    `SELECT p.*, COALESCE((SELECT SUM(amount) FROM party_ledger WHERE party_id = p.id), 0) AS balance,
            (SELECT MAX(date)::text FROM party_ledger WHERE party_id = p.id) AS last_entry
       FROM parties p WHERE p.id = $1`,
    [id],
  );
}

export type LedgerRow = {
  id: number;
  date: string;
  kind: string;
  amount: number;
  mode: string | null;
  ref_type: string | null;
  ref_id: number | null;
  note: string | null;
  ref_label: string | null;
  running: number;
};

export async function getPartyLedger(partyId: number): Promise<LedgerRow[]> {
  return q<LedgerRow>(
    `SELECT l.id, l.date, l.kind, l.amount, l.mode, l.ref_type, l.ref_id, l.note,
            CASE WHEN l.ref_type = 'invoice' THEN i.number
                 WHEN l.ref_type = 'purchase' THEN COALESCE('Bill ' || p.bill_no, 'Purchase #' || p.id)
            END AS ref_label,
            SUM(l.amount) OVER (ORDER BY l.date, l.id) AS running
       FROM party_ledger l
       LEFT JOIN invoices i ON l.ref_type = 'invoice' AND i.id = l.ref_id
       LEFT JOIN purchases p ON l.ref_type = 'purchase' AND p.id = l.ref_id
      WHERE l.party_id = $1
      ORDER BY l.date, l.id`,
    [partyId],
  );
}

export type InvoiceRow = {
  id: number;
  number: string;
  date: string;
  party_id: number | null;
  party_name: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_gstin: string | null;
  place_of_supply: string;
  location_id: number;
  location_name: string;
  inclusive: boolean;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  round_off: number;
  total: number;
  paid: number;
  payment_mode: string;
  status: string;
  notes: string | null;
  created_by_name: string | null;
};

const INVOICE_SELECT = `
  SELECT inv.*, p.name AS party_name, loc.name AS location_name, u.name AS created_by_name
    FROM invoices inv
    LEFT JOIN parties p ON p.id = inv.party_id
    JOIN locations loc ON loc.id = inv.location_id
    LEFT JOIN users u ON u.id = inv.created_by`;

export async function listInvoices(opts: { from?: string; to?: string; search?: string }): Promise<InvoiceRow[]> {
  return q<InvoiceRow>(
    `${INVOICE_SELECT}
      WHERE ($1::date IS NULL OR inv.date >= $1) AND ($2::date IS NULL OR inv.date <= $2)
        AND ($3::text IS NULL OR inv.number ILIKE '%' || $3 || '%' OR p.name ILIKE '%' || $3 || '%'
             OR inv.customer_name ILIKE '%' || $3 || '%')
      ORDER BY inv.date DESC, inv.id DESC
      LIMIT 300`,
    [opts.from || null, opts.to || null, opts.search || null],
  );
}

export type InvoiceLine = {
  id: number;
  variant_id: number;
  description: string;
  hsn: string | null;
  qty: number;
  unit: string;
  base_qty: number;
  rate: number;
  discount_pct: number;
  gst_rate: number;
  taxable: number;
  tax: number;
  amount: number;
  cost: number;
};

export async function getInvoice(id: number) {
  const inv = await q1<InvoiceRow>(`${INVOICE_SELECT} WHERE inv.id = $1`, [id]);
  if (!inv) return null;
  const lines = await q<InvoiceLine>("SELECT * FROM invoice_lines WHERE invoice_id = $1 ORDER BY id", [id]);
  const party = inv.party_id ? await getParty(inv.party_id) : null;
  return { inv, lines, party };
}

export type PurchaseRow = {
  id: number;
  supplier_id: number;
  supplier_name: string;
  bill_no: string | null;
  date: string;
  location_name: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
  paid: number;
  payment_mode: string | null;
  notes: string | null;
};

export async function listPurchases(opts: { from?: string; to?: string }): Promise<PurchaseRow[]> {
  return q<PurchaseRow>(
    `SELECT pu.*, p.name AS supplier_name, loc.name AS location_name
       FROM purchases pu JOIN parties p ON p.id = pu.supplier_id JOIN locations loc ON loc.id = pu.location_id
      WHERE ($1::date IS NULL OR pu.date >= $1) AND ($2::date IS NULL OR pu.date <= $2)
      ORDER BY pu.date DESC, pu.id DESC LIMIT 300`,
    [opts.from || null, opts.to || null],
  );
}

export async function getPurchase(id: number) {
  const pu = await q1<PurchaseRow>(
    `SELECT pu.*, p.name AS supplier_name, loc.name AS location_name
       FROM purchases pu JOIN parties p ON p.id = pu.supplier_id JOIN locations loc ON loc.id = pu.location_id
      WHERE pu.id = $1`,
    [id],
  );
  if (!pu) return null;
  const lines = await q("SELECT * FROM purchase_lines WHERE purchase_id = $1 ORDER BY id", [id]);
  return { pu, lines };
}

export async function getItem(id: number) {
  const item = await q1("SELECT * FROM items WHERE id = $1", [id]);
  if (!item) return null;
  const variants = await q("SELECT * FROM variants WHERE item_id = $1 ORDER BY id", [id]);
  return { item, variants };
}

export async function itemCategories(): Promise<string[]> {
  const rows = await q<{ category: string }>(
    "SELECT DISTINCT category FROM items WHERE category IS NOT NULL AND category <> '' ORDER BY 1",
  );
  return rows.map((r) => r.category);
}

export async function dashboardStats(today: string) {
  const month = today.slice(0, 7);
  const [sales, monthSales, collections, receipts, balances, lowStock, profit, recent] = await Promise.all([
    q1<{ n: number; total: number; due: number }>(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(total - paid), 0) AS due
         FROM invoices WHERE date = $1 AND status = 'active'`,
      [today],
    ),
    q1<{ n: number; total: number }>(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(total), 0) AS total FROM invoices
        WHERE to_char(date, 'YYYY-MM') = $1 AND status = 'active'`,
      [month],
    ),
    q<{ mode: string; amount: number }>(
      `SELECT payment_mode AS mode, SUM(paid) AS amount FROM invoices
        WHERE date = $1 AND status = 'active' AND paid > 0 GROUP BY 1`,
      [today],
    ),
    q<{ mode: string; amount: number }>(
      `SELECT COALESCE(mode, 'cash') AS mode, -SUM(amount) AS amount FROM party_ledger
        WHERE date = $1 AND kind = 'payment_in' AND ref_type IS NULL GROUP BY 1`,
      [today],
    ),
    q1<{ receivable: number; payable: number; overdue_parties: number }>(
      `SELECT COALESCE(SUM(CASE WHEN bal > 0 THEN bal END), 0) AS receivable,
              COALESCE(-SUM(CASE WHEN bal < 0 THEN bal END), 0) AS payable,
              COUNT(*) FILTER (WHERE bal > 0)::int AS overdue_parties
         FROM (SELECT party_id, SUM(amount) AS bal FROM party_ledger GROUP BY party_id) b`,
    ),
    q<{ id: number; item_name: string; variant_name: string; total: number; reorder_level: number; unit: string }>(
      `SELECT v.id, i.name AS item_name, v.name AS variant_name, COALESCE(s.total, 0) AS total, v.reorder_level, i.unit
         FROM variants v JOIN items i ON i.id = v.item_id
         LEFT JOIN (SELECT variant_id, SUM(qty) AS total FROM stock_moves GROUP BY 1) s ON s.variant_id = v.id
        WHERE v.active AND i.active AND v.reorder_level > 0 AND COALESCE(s.total, 0) <= v.reorder_level
        ORDER BY COALESCE(s.total, 0) / NULLIF(v.reorder_level, 0), i.name LIMIT 50`,
    ),
    q1<{ taxable: number; cost: number }>(
      `SELECT COALESCE(SUM(l.taxable), 0) AS taxable, COALESCE(SUM(l.cost), 0) AS cost
         FROM invoice_lines l JOIN invoices inv ON inv.id = l.invoice_id
        WHERE inv.date = $1 AND inv.status = 'active'`,
      [today],
    ),
    q<InvoiceRow>(`${INVOICE_SELECT} ORDER BY inv.id DESC LIMIT 8`),
  ]);
  const byMode: Record<string, number> = {};
  for (const r of [...collections, ...receipts]) byMode[r.mode] = (byMode[r.mode] ?? 0) + Number(r.amount);
  return {
    today: sales ?? { n: 0, total: 0, due: 0 },
    month: monthSales ?? { n: 0, total: 0 },
    byMode,
    balances: balances ?? { receivable: 0, payable: 0, overdue_parties: 0 },
    lowStock,
    profit: profit ?? { taxable: 0, cost: 0 },
    recent,
  };
}
