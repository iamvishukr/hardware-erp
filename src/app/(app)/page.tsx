import Link from "next/link";
import { LoadSampleButton } from "@/components/LoadSampleButton";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { q1 } from "@/lib/db";
import { dashboardStats } from "@/lib/data";
import { fmtDate, inr, qty, todayISO } from "@/lib/format";

export const metadata = { title: "Dashboard" };

const MODE_LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank" };

export default async function Dashboard() {
  const user = await requireUser();
  const today = todayISO();
  const [d, items] = await Promise.all([
    dashboardStats(today),
    q1<{ n: number }>("SELECT COUNT(*)::int AS n FROM items"),
  ]);
  const isOwner = user.role === "owner";
  const profit = d.profit.taxable - d.profit.cost;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Namaste, ${user.name.split(" ")[0]}`}
        subtitle={`Aaj ka hisaab · ${fmtDate(today)}`}
        actions={
          <>
            <Link href="/billing" className="btn btn-primary">New bill</Link>
            <Link href="/parties?kind=contractor" className="btn">Receive payment</Link>
            {isOwner && <Link href="/purchases/new" className="btn">Add purchase</Link>}
          </>
        }
      />

      {(items?.n ?? 0) === 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-brand-500 bg-brand-50 p-4">
          <div>
            <div className="font-medium">No items yet</div>
            <div className="text-sm text-slate-600">Add your items, or load a sample catalogue to try the ERP.</div>
          </div>
          <div className="flex gap-2">
            <Link href="/items/new" className="btn">Add item</Link>
            {isOwner && <LoadSampleButton />}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Aaj ki bikri (today's sales)" value={inr(d.today.total)} hint={`${d.today.n} bills`} href="/invoices" />
        <Stat
          label="Aaj ka collection"
          value={inr(Object.values(d.byMode).reduce((a, b) => a + b, 0))}
          hint={
            Object.keys(d.byMode).length
              ? Object.entries(d.byMode).map(([m, v]) => `${MODE_LABEL[m] ?? m} ${inr(v)}`).join(" · ")
              : "No payments yet"
          }
          tone="good"
        />
        <Stat
          label="Udhaar baaki (to collect)"
          value={inr(d.balances.receivable)}
          hint={`${d.balances.overdue_parties} parties`}
          tone={d.balances.receivable > 0 ? "warn" : "default"}
          href="/parties"
        />
        {isOwner ? (
          <Stat
            label="Aaj ka profit (approx.)"
            value={inr(profit)}
            hint="Sale value minus purchase cost, before GST"
            tone={profit >= 0 ? "good" : "bad"}
          />
        ) : (
          <Stat label="Udhaar given today" value={inr(d.today.due)} />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="This month's sales" value={inr(d.month.total)} hint={`${d.month.n} bills`} />
        {isOwner && <Stat label="Udhaar given today" value={inr(d.today.due)} />}
        {isOwner && <Stat label="Supplier ko dena (payable)" value={inr(d.balances.payable)} href="/parties?kind=supplier" />}
        <Stat
          label="Low stock items"
          value={d.lowStock.length}
          tone={d.lowStock.length ? "bad" : "good"}
          hint={d.lowStock.length ? "At or below reorder level" : "All good"}
          href="/reports?tab=lowstock"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-medium">Recent bills</h2>
            <Link href="/invoices" className="text-sm text-brand-700">All bills</Link>
          </div>
          {d.recent.length === 0 ? (
            <Empty>No bills yet. Make your first bill.</Empty>
          ) : (
            <table className="tbl">
              <tbody>
                {d.recent.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <Link href={`/invoices/${inv.id}`} className="font-medium text-brand-700">{inv.number}</Link>
                      <div className="text-xs text-slate-500">{inv.party_name ?? inv.customer_name ?? "Walk-in"}</div>
                    </td>
                    <td className="text-xs text-slate-500">{fmtDate(inv.date)}</td>
                    <td className="num">
                      {inr(inv.total)}
                      {inv.status === "cancelled" ? (
                        <div className="text-xs text-red-600">Cancelled</div>
                      ) : inv.total - inv.paid > 0 ? (
                        <div className="text-xs text-amber-700">Udhaar {inr(inv.total - inv.paid)}</div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-medium">Maal khatam hone wala (low stock)</h2>
            {isOwner && <Link href="/purchases/new" className="text-sm text-brand-700">Add purchase</Link>}
          </div>
          {d.lowStock.length === 0 ? (
            <Empty>Nothing is below its reorder level.</Empty>
          ) : (
            <table className="tbl">
              <tbody>
                {d.lowStock.slice(0, 8).map((v) => (
                  <tr key={v.id}>
                    <td>{v.item_name} {v.variant_name}</td>
                    <td className="num text-red-700">{qty(v.total)} {v.unit}</td>
                    <td className="num text-xs text-slate-500">reorder at {qty(v.reorder_level)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
