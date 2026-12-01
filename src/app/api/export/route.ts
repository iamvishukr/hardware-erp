import { getUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { gstReport, toCsv } from "@/lib/reports";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.role !== "owner") return new Response("Not allowed", { status: 403 });
  const url = new URL(req.url);
  const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("month") ?? "") ? url.searchParams.get("month")! : null;
  const type = url.searchParams.get("type") ?? "sales";
  if (!month) return new Response("month=YYYY-MM is required", { status: 400 });

  let csv = "";
  if (type === "sales") {
    const rows = await q(
      `SELECT i.number, i.date, COALESCE(p.name, i.customer_name, 'Walk-in') AS name, COALESCE(p.gstin, i.customer_gstin) AS gstin,
              i.place_of_supply, i.taxable, i.cgst, i.sgst, i.igst, i.round_off, i.total, i.paid, i.payment_mode, i.status
         FROM invoices i LEFT JOIN parties p ON p.id = i.party_id
        WHERE to_char(i.date, 'YYYY-MM') = $1 ORDER BY i.date, i.id`,
      [month],
    );
    csv = toCsv([
      ["Invoice no", "Date", "Customer", "GSTIN", "Place of supply", "Taxable", "CGST", "SGST", "IGST", "Round off", "Total", "Paid", "Mode", "Status"],
      ...rows.map((r) => [r.number, r.date, r.name, r.gstin, r.place_of_supply, r.taxable, r.cgst, r.sgst, r.igst, r.round_off, r.total, r.paid, r.payment_mode, r.status]),
    ]);
  } else if (type === "hsn") {
    const { hsn } = await gstReport(month);
    csv = toCsv([
      ["HSN", "GST rate", "Unit", "Quantity", "Taxable value", "Tax"],
      ...hsn.map((h) => [h.hsn, h.gst_rate, h.unit, h.qty, h.taxable, h.tax]),
    ]);
  } else if (type === "purchases") {
    const rows = await q(
      `SELECT pu.date, p.name, p.gstin, pu.bill_no, pu.taxable, pu.cgst, pu.sgst, pu.igst, pu.total, pu.paid
         FROM purchases pu JOIN parties p ON p.id = pu.supplier_id
        WHERE to_char(pu.date, 'YYYY-MM') = $1 ORDER BY pu.date, pu.id`,
      [month],
    );
    csv = toCsv([
      ["Date", "Supplier", "GSTIN", "Bill no", "Taxable", "CGST", "SGST", "IGST", "Total", "Paid"],
      ...rows.map((r) => [r.date, r.name, r.gstin, r.bill_no, r.taxable, r.cgst, r.sgst, r.igst, r.total, r.paid]),
    ]);
  } else {
    return new Response("Unknown type", { status: 400 });
  }

  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${type}-${month}.csv"`,
    },
  });
}
