import Link from "next/link";
import { Empty, PageHeader } from "@/components/ui";
import { requireOwnerPage } from "@/lib/auth";
import { listPurchases } from "@/lib/data";
import { addDays, fmtDate, inr, todayISO } from "@/lib/format";

export const metadata = { title: "Purchases" };

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireOwnerPage();
  const sp = await searchParams;
  const today = todayISO();
  const from = sp.from ?? addDays(today, -60);
  const to = sp.to ?? today;
  const rows = await listPurchases({ from, to });
  const total = rows.reduce((a, r) => a + r.total, 0);
  const tax = rows.reduce((a, r) => a + r.cgst + r.sgst + r.igst, 0);
  return (
    <div>
      <PageHeader
        title="Purchases"
        subtitle={`${rows.length} bills · ${inr(total)} · GST input ${inr(tax)}`}
        actions={<Link href="/purchases/new" className="btn btn-primary">Add purchase</Link>}
      />
      <form className="card mb-4 flex flex-wrap items-end gap-3 p-3">
        <label><span className="label">From</span><input type="date" name="from" defaultValue={from} className="input" /></label>
        <label><span className="label">To</span><input type="date" name="to" defaultValue={to} className="input" /></label>
        <button className="btn">Show</button>
      </form>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <Empty>No purchases in this period.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Date</th>
                <th>Supplier</th>
                <th>Bill no.</th>
                <th>Into</th>
                <th className="num">Taxable</th>
                <th className="num">GST</th>
                <th className="num">Total</th>
                <th className="num">Paid</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDate(r.date)}</td>
                  <td>
                    <Link href={`/purchases/${r.id}`} className="font-medium text-brand-700">{r.supplier_name}</Link>
                  </td>
                  <td>{r.bill_no ?? "-"}</td>
                  <td>{r.location_name}</td>
                  <td className="num">{inr(r.taxable)}</td>
                  <td className="num">{inr(r.cgst + r.sgst + r.igst)}</td>
                  <td className="num font-medium">{inr(r.total)}</td>
                  <td className="num">{inr(r.paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
