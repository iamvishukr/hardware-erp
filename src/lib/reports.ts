import { q, q1 } from "./db";

const ACTIVE_MONTH = "to_char(i.date, 'YYYY-MM') = $1 AND i.status = 'active'";

export async function gstReport(month: string) {
  const [totals, byRate, b2b, hsn, itc] = await Promise.all([
    q1<{ n: number; taxable: number; cgst: number; sgst: number; igst: number; total: number; b2b_n: number; b2c_taxable: number; b2b_taxable: number }>(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(i.taxable),0) AS taxable, COALESCE(SUM(i.cgst),0) AS cgst,
              COALESCE(SUM(i.sgst),0) AS sgst, COALESCE(SUM(i.igst),0) AS igst, COALESCE(SUM(i.total),0) AS total,
              COUNT(*) FILTER (WHERE COALESCE(p.gstin, i.customer_gstin) IS NOT NULL)::int AS b2b_n,
              COALESCE(SUM(i.taxable) FILTER (WHERE COALESCE(p.gstin, i.customer_gstin) IS NULL),0) AS b2c_taxable,
              COALESCE(SUM(i.taxable) FILTER (WHERE COALESCE(p.gstin, i.customer_gstin) IS NOT NULL),0) AS b2b_taxable
         FROM invoices i LEFT JOIN parties p ON p.id = i.party_id WHERE ${ACTIVE_MONTH}`,
      [month],
    ),
    q<{ gst_rate: number; taxable: number; tax: number }>(
      `SELECT l.gst_rate, SUM(l.taxable) AS taxable, SUM(l.tax) AS tax
         FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id WHERE ${ACTIVE_MONTH}
        GROUP BY 1 ORDER BY 1`,
      [month],
    ),
    q<{ id: number; number: string; date: string; name: string; gstin: string; place_of_supply: string;
      taxable: number; tax: number; total: number }>(
      `SELECT i.id, i.number, i.date, COALESCE(p.name, i.customer_name) AS name, COALESCE(p.gstin, i.customer_gstin) AS gstin,
              i.place_of_supply, i.taxable, i.cgst + i.sgst + i.igst AS tax, i.total
         FROM invoices i LEFT JOIN parties p ON p.id = i.party_id
        WHERE ${ACTIVE_MONTH} AND COALESCE(p.gstin, i.customer_gstin) IS NOT NULL
        ORDER BY i.date, i.id`,
      [month],
    ),
    q<{ hsn: string; gst_rate: number; unit: string; qty: number; taxable: number; tax: number }>(
      `SELECT COALESCE(NULLIF(l.hsn, ''), '-') AS hsn, l.gst_rate, it.unit, SUM(l.base_qty) AS qty,
              SUM(l.taxable) AS taxable, SUM(l.tax) AS tax
         FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
         JOIN variants v ON v.id = l.variant_id JOIN items it ON it.id = v.item_id
        WHERE ${ACTIVE_MONTH}
        GROUP BY 1, 2, 3 ORDER BY 1, 2`,
      [month],
    ),
    q1<{ n: number; taxable: number; cgst: number; sgst: number; igst: number }>(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(taxable),0) AS taxable, COALESCE(SUM(cgst),0) AS cgst,
              COALESCE(SUM(sgst),0) AS sgst, COALESCE(SUM(igst),0) AS igst
         FROM purchases WHERE to_char(date, 'YYYY-MM') = $1`,
      [month],
    ),
  ]);
  return { totals, byRate, b2b, hsn, itc };
}

export async function dayBook(date: string) {
  const [sales, purchases, payments] = await Promise.all([
    q<{ id: number; number: string; name: string | null; total: number; paid: number; payment_mode: string; status: string }>(
      `SELECT i.id, i.number, COALESCE(p.name, i.customer_name) AS name, i.total, i.paid, i.payment_mode, i.status
         FROM invoices i LEFT JOIN parties p ON p.id = i.party_id WHERE i.date = $1 ORDER BY i.id`,
      [date],
    ),
    q<{ id: number; supplier: string; bill_no: string | null; total: number; paid: number; payment_mode: string | null }>(
      `SELECT pu.id, p.name AS supplier, pu.bill_no, pu.total, pu.paid, pu.payment_mode
         FROM purchases pu JOIN parties p ON p.id = pu.supplier_id WHERE pu.date = $1 ORDER BY pu.id`,
      [date],
    ),
    q<{ id: number; party_id: number; name: string; kind: string; amount: number; mode: string | null; note: string | null }>(
      `SELECT l.id, l.party_id, p.name, l.kind, l.amount, l.mode, l.note
         FROM party_ledger l JOIN parties p ON p.id = l.party_id
        WHERE l.date = $1 AND l.kind IN ('payment_in', 'payment_out') AND l.ref_type IS NULL ORDER BY l.id`,
      [date],
    ),
  ]);
  const active = sales.filter((s) => s.status === "active");
  const cashIn =
    active.filter((s) => s.payment_mode === "cash").reduce((a, s) => a + s.paid, 0) +
    payments.filter((p) => p.kind === "payment_in" && (p.mode ?? "cash") === "cash").reduce((a, p) => a - p.amount, 0);
  const cashOut =
    purchases.filter((p) => p.payment_mode === "cash").reduce((a, p) => a + p.paid, 0) +
    payments.filter((p) => p.kind === "payment_out" && (p.mode ?? "cash") === "cash").reduce((a, p) => a + p.amount, 0);
  return { sales, purchases, payments, cashIn, cashOut };
}

export async function deadStock(days: number) {
  return q<{ id: number; label: string; unit: string; total: number; value: number; last_sale: string | null }>(
    `SELECT v.id, i.name || CASE WHEN v.name <> '' THEN ' ' || v.name ELSE '' END AS label, i.unit,
            s.total, s.total * v.purchase_price AS value, ls.last_sale::text AS last_sale
       FROM variants v JOIN items i ON i.id = v.item_id
       JOIN (SELECT variant_id, SUM(qty) AS total FROM stock_moves GROUP BY 1) s ON s.variant_id = v.id
       LEFT JOIN (SELECT variant_id, MAX(created_at)::date AS last_sale FROM stock_moves WHERE kind = 'sale' GROUP BY 1) ls
              ON ls.variant_id = v.id
       JOIN (SELECT variant_id, MIN(created_at)::date AS first_in FROM stock_moves WHERE qty > 0 GROUP BY 1) fi
              ON fi.variant_id = v.id
      WHERE s.total > 0
        AND COALESCE(ls.last_sale, fi.first_in) < CURRENT_DATE - $1::int
      ORDER BY value DESC`,
    [days],
  );
}

export async function lowStock() {
  return q<{ id: number; label: string; unit: string; total: number; reorder_level: number; purchase_price: number }>(
    `SELECT v.id, i.name || CASE WHEN v.name <> '' THEN ' ' || v.name ELSE '' END AS label, i.unit,
            COALESCE(s.total, 0) AS total, v.reorder_level, v.purchase_price
       FROM variants v JOIN items i ON i.id = v.item_id
       LEFT JOIN (SELECT variant_id, SUM(qty) AS total FROM stock_moves GROUP BY 1) s ON s.variant_id = v.id
      WHERE v.active AND i.active AND v.reorder_level > 0 AND COALESCE(s.total, 0) <= v.reorder_level
      ORDER BY i.name, v.id`,
  );
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = c === null || c === undefined ? "" : String(c);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");
}
