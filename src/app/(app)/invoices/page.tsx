import Link from "next/link";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listInvoices } from "@/lib/data";
import { addDays, fmtDate, inr, r2, todayISO } from "@/lib/format";

export const metadata = { title: "Bills" };

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; q?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const today = todayISO();
  const from = sp.from ?? addDays(today, -30);
  const to = sp.to ?? today;
  const rows = await listInvoices({ from, to, search: sp.q?.trim() || undefined });
  const active = rows.filter((r) => r.status === "active");
  const total = active.reduce((a, r) => a + r.total, 0);
  const due = active.reduce((a, r) => a + (r.total - r.paid), 0);

  return (
    <div>
      <PageHeader
        title="Bills"
        subtitle={`${active.length} bills · ${inr(total)} · udhaar ${inr(due)}`}
        actions={<Link href="/billing" className="btn btn-primary">New bill</Link>}
      />
      <form className="card mb-4 flex flex-wrap items-end gap-3 p-3">
        <label>
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={from} className="input" />
        </label>
        <label>
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={to} className="input" />
        </label>
        <label className="min-w-48 flex-1">
          <span className="label">Search bill no. or customer</span>
          <input name="q" defaultValue={sp.q ?? ""} className="input" />
        </label>
        <button className="btn">Show</button>
      </form>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <Empty>No bills in this period.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Bill no.</th>
                <th>Date</th>
                <th>Customer</th>
                <th className="num">Total</th>
                <th className="num">Paid</th>
                <th className="num">Udhaar</th>
                <th>Mode</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const d = r2(r.total - r.paid);
                return (
                  <tr key={r.id} className={r.status === "cancelled" ? "text-slate-400 line-through" : ""}>
                    <td>
                      <Link href={`/invoices/${r.id}`} className="font-medium text-brand-700">{r.number}</Link>
                    </td>
                    <td>{fmtDate(r.date)}</td>
                    <td>
                      {r.party_id ? (
                        <Link href={`/parties/${r.party_id}`} className="hover:underline">{r.party_name}</Link>
                      ) : (
                        r.customer_name ?? "Walk-in"
                      )}
                      {r.customer_gstin && <span className="badge ml-1 bg-slate-100 text-slate-600">B2B</span>}
                    </td>
                    <td className="num">{inr(r.total)}</td>
                    <td className="num">{inr(r.paid)}</td>
                    <td className={`num ${d > 0 && r.status === "active" ? "text-amber-700" : ""}`}>{d > 0 ? inr(d) : "-"}</td>
                    <td className="capitalize">{r.status === "cancelled" ? "cancelled" : r.payment_mode}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
