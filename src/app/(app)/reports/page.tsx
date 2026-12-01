import Link from "next/link";
import { Empty, PageHeader, Stat, Tabs } from "@/components/ui";
import { requireOwnerPage } from "@/lib/auth";
import { getSettings, listParties } from "@/lib/data";
import { fmtDate, inr, monthISO, qty, todayISO, whatsappLink } from "@/lib/format";
import { reminderText } from "@/lib/reminder";
import { dayBook, deadStock, gstReport, lowStock } from "@/lib/reports";
import { stateName } from "@/lib/states";

export const metadata = { title: "Reports" };

type SP = { tab?: string; month?: string; date?: string; days?: string };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireOwnerPage();
  const sp = await searchParams;
  const tab = sp.tab ?? "gst";
  const tabs = [
    { key: "gst", label: "GST summary", href: "/reports?tab=gst" },
    { key: "daybook", label: "Day book", href: "/reports?tab=daybook" },
    { key: "outstanding", label: "Udhaar list", href: "/reports?tab=outstanding" },
    { key: "lowstock", label: "Low stock", href: "/reports?tab=lowstock" },
    { key: "deadstock", label: "Dead stock", href: "/reports?tab=deadstock" },
  ];
  return (
    <div>
      <PageHeader title="Reports & GST" subtitle="Numbers for you and your CA." />
      <Tabs items={tabs} active={tab} />
      {tab === "gst" && <GstTab month={/^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : monthISO()} />}
      {tab === "daybook" && <DayBookTab date={/^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : todayISO()} />}
      {tab === "outstanding" && <OutstandingTab />}
      {tab === "lowstock" && <LowStockTab />}
      {tab === "deadstock" && <DeadStockTab days={Math.max(15, Number(sp.days) || 90)} />}
    </div>
  );
}

async function GstTab({ month }: { month: string }) {
  const r = await gstReport(month);
  const t = r.totals!;
  const outTax = t.cgst + t.sgst + t.igst;
  const inTax = (r.itc?.cgst ?? 0) + (r.itc?.sgst ?? 0) + (r.itc?.igst ?? 0);
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="gst" />
        <label><span className="label">Month</span><input type="month" name="month" defaultValue={month} className="input" /></label>
        <button className="btn">Show</button>
        <a className="btn" href={`/api/export?type=sales&month=${month}`}>Sales register CSV</a>
        <a className="btn" href={`/api/export?type=hsn&month=${month}`}>HSN summary CSV</a>
        <a className="btn" href={`/api/export?type=purchases&month=${month}`}>Purchase register CSV</a>
      </form>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales (taxable)" value={inr(t.taxable)} hint={`${t.n} bills · B2B ${t.b2b_n}`} />
        <Stat label="Output GST" value={inr(outTax)} hint={`CGST ${inr(t.cgst)} · SGST ${inr(t.sgst)} · IGST ${inr(t.igst)}`} />
        <Stat label="Input GST (purchases)" value={inr(inTax)} hint={`${r.itc?.n ?? 0} purchase bills`} />
        <Stat
          label="Approx. GST payable"
          value={inr(Math.max(outTax - inTax, 0))}
          hint={outTax >= inTax ? "Output minus input. Confirm with your CA." : `Input credit of ${inr(inTax - outTax)} carries forward. Confirm with your CA.`}
          tone="warn"
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="border-b border-slate-100 px-4 py-3 font-medium">Sales by GST rate</h2>
          <table className="tbl">
            <thead><tr><th>Rate</th><th className="num">Taxable</th><th className="num">Tax</th></tr></thead>
            <tbody>
              {r.byRate.length === 0 && <tr><td colSpan={3} className="text-center text-slate-500">No sales</td></tr>}
              {r.byRate.map((x) => (
                <tr key={x.gst_rate}><td>{x.gst_rate}%</td><td className="num">{inr(x.taxable)}</td><td className="num">{inr(x.tax)}</td></tr>
              ))}
              <tr className="font-medium"><td>B2C (no GSTIN)</td><td className="num">{inr(t.b2c_taxable)}</td><td /></tr>
              <tr className="font-medium"><td>B2B (with GSTIN)</td><td className="num">{inr(t.b2b_taxable)}</td><td /></tr>
            </tbody>
          </table>
        </section>
        <section className="card overflow-x-auto">
          <h2 className="border-b border-slate-100 px-4 py-3 font-medium">HSN summary</h2>
          <table className="tbl">
            <thead><tr><th>HSN</th><th>Rate</th><th className="num">Qty</th><th className="num">Taxable</th><th className="num">Tax</th></tr></thead>
            <tbody>
              {r.hsn.length === 0 && <tr><td colSpan={5} className="text-center text-slate-500">No sales</td></tr>}
              {r.hsn.map((h) => (
                <tr key={`${h.hsn}-${h.gst_rate}-${h.unit}`}>
                  <td>{h.hsn}</td><td>{h.gst_rate}%</td><td className="num">{qty(h.qty)} {h.unit}</td>
                  <td className="num">{inr(h.taxable)}</td><td className="num">{inr(h.tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-100 px-4 py-3 font-medium">B2B invoices (for GSTR-1)</h2>
        {r.b2b.length === 0 ? <Empty>No B2B invoices this month.</Empty> : (
          <table className="tbl">
            <thead><tr><th>Invoice</th><th>Date</th><th>Buyer</th><th>GSTIN</th><th>Place of supply</th><th className="num">Taxable</th><th className="num">Tax</th><th className="num">Total</th></tr></thead>
            <tbody>
              {r.b2b.map((b) => (
                <tr key={b.id}>
                  <td><Link className="text-brand-700" href={`/invoices/${b.id}`}>{b.number}</Link></td>
                  <td>{fmtDate(b.date)}</td><td>{b.name}</td><td>{b.gstin}</td><td>{stateName(b.place_of_supply)}</td>
                  <td className="num">{inr(b.taxable)}</td><td className="num">{inr(b.tax)}</td><td className="num">{inr(b.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

async function DayBookTab({ date }: { date: string }) {
  const d = await dayBook(date);
  const salesTotal = d.sales.filter((s) => s.status === "active").reduce((a, s) => a + s.total, 0);
  return (
    <div className="space-y-4">
      <form className="flex items-end gap-2">
        <input type="hidden" name="tab" value="daybook" />
        <label><span className="label">Date</span><input type="date" name="date" defaultValue={date} className="input" /></label>
        <button className="btn">Show</button>
      </form>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales" value={inr(salesTotal)} hint={`${d.sales.length} bills`} />
        <Stat label="Cash in" value={inr(d.cashIn)} tone="good" />
        <Stat label="Cash out" value={inr(d.cashOut)} tone="bad" />
        <Stat label="Net cash for the day" value={inr(d.cashIn - d.cashOut)} hint="Match this with your galla" />
      </div>
      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-100 px-4 py-3 font-medium">Bills</h2>
        {d.sales.length === 0 ? <Empty>No bills.</Empty> : (
          <table className="tbl">
            <thead><tr><th>Bill</th><th>Customer</th><th className="num">Total</th><th className="num">Paid</th><th>Mode</th></tr></thead>
            <tbody>
              {d.sales.map((s) => (
                <tr key={s.id} className={s.status === "cancelled" ? "text-slate-400 line-through" : ""}>
                  <td><Link className="text-brand-700" href={`/invoices/${s.id}`}>{s.number}</Link></td>
                  <td>{s.name ?? "Walk-in"}</td><td className="num">{inr(s.total)}</td><td className="num">{inr(s.paid)}</td>
                  <td className="capitalize">{s.payment_mode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="border-b border-slate-100 px-4 py-3 font-medium">Payments received / made</h2>
          {d.payments.length === 0 ? <Empty>None.</Empty> : (
            <table className="tbl"><tbody>
              {d.payments.map((p) => (
                <tr key={p.id}>
                  <td><Link className="text-brand-700" href={`/parties/${p.party_id}`}>{p.name}</Link>
                    <div className="text-xs text-slate-500">{p.note}</div></td>
                  <td className="capitalize">{p.mode}</td>
                  <td className={`num ${p.kind === "payment_in" ? "text-green-700" : "text-red-700"}`}>
                    {p.kind === "payment_in" ? "+" : "-"}{inr(Math.abs(p.amount))}
                  </td>
                </tr>
              ))}
            </tbody></table>
          )}
        </section>
        <section className="card overflow-x-auto">
          <h2 className="border-b border-slate-100 px-4 py-3 font-medium">Purchases</h2>
          {d.purchases.length === 0 ? <Empty>None.</Empty> : (
            <table className="tbl"><tbody>
              {d.purchases.map((p) => (
                <tr key={p.id}>
                  <td><Link className="text-brand-700" href={`/purchases/${p.id}`}>{p.supplier}</Link>
                    <div className="text-xs text-slate-500">{p.bill_no}</div></td>
                  <td className="num">{inr(p.total)}</td>
                  <td className="num text-xs text-slate-500">paid {inr(p.paid)}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </section>
      </div>
    </div>
  );
}

async function OutstandingTab() {
  const [parties, settings] = await Promise.all([listParties(), getSettings()]);
  const receivable = parties.filter((p) => p.balance > 0).sort((a, b) => b.balance - a.balance);
  const payable = parties.filter((p) => p.balance < 0).sort((a, b) => a.balance - b.balance);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-100 px-4 py-3 font-medium">
          To collect · {inr(receivable.reduce((a, p) => a + p.balance, 0))}
        </h2>
        {receivable.length === 0 ? <Empty>No udhaar pending.</Empty> : (
          <table className="tbl"><tbody>
            {receivable.map((p) => (
              <tr key={p.id}>
                <td><Link className="font-medium text-brand-700" href={`/parties/${p.id}`}>{p.name}</Link>
                  <div className="text-xs text-slate-500">last entry {p.last_entry ? fmtDate(p.last_entry) : "-"}</div></td>
                <td className="num font-medium text-amber-700">{inr(p.balance)}</td>
                <td className="text-right">
                  <a className="btn btn-sm" target="_blank" rel="noreferrer"
                    href={whatsappLink(p.phone, reminderText(p.name, p.balance, settings?.shop_name ?? "", settings?.upi_id ?? null))}>
                    Remind
                  </a>
                </td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>
      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-100 px-4 py-3 font-medium">
          To pay suppliers · {inr(payable.reduce((a, p) => a - p.balance, 0))}
        </h2>
        {payable.length === 0 ? <Empty>Nothing to pay.</Empty> : (
          <table className="tbl"><tbody>
            {payable.map((p) => (
              <tr key={p.id}>
                <td><Link className="font-medium text-brand-700" href={`/parties/${p.id}`}>{p.name}</Link></td>
                <td className="num font-medium text-purple-700">{inr(-p.balance)}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>
    </div>
  );
}

async function LowStockTab() {
  const rows = await lowStock();
  return (
    <section className="card overflow-x-auto">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 className="font-medium">At or below reorder level · {rows.length}</h2>
        <Link href="/purchases/new" className="btn btn-sm">Add purchase</Link>
      </div>
      {rows.length === 0 ? <Empty>Everything is above its reorder level.</Empty> : (
        <table className="tbl">
          <thead><tr><th>Item</th><th className="num">In stock</th><th className="num">Reorder at</th><th className="num">Last purchase rate</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.label}</td>
                <td className="num text-red-700">{qty(r.total)} {r.unit}</td>
                <td className="num">{qty(r.reorder_level)}</td>
                <td className="num">{inr(r.purchase_price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

async function DeadStockTab({ days }: { days: number }) {
  const rows = await deadStock(days);
  const value = rows.reduce((a, r) => a + r.value, 0);
  return (
    <div className="space-y-3">
      <form className="flex items-end gap-2">
        <input type="hidden" name="tab" value="deadstock" />
        <label><span className="label">Not sold for (days)</span>
          <select name="days" defaultValue={String(days)} className="input">
            {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{d} days</option>)}
          </select>
        </label>
        <button className="btn">Show</button>
      </form>
      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-100 px-4 py-3 font-medium">
          Paisa phansa hua (dead stock) · {inr(value)} at purchase price
        </h2>
        {rows.length === 0 ? <Empty>No dead stock for this period.</Empty> : (
          <table className="tbl">
            <thead><tr><th>Item</th><th className="num">Stock</th><th className="num">Value</th><th>Last sold</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.label}</td>
                  <td className="num">{qty(r.total)} {r.unit}</td>
                  <td className="num">{inr(r.value)}</td>
                  <td>{r.last_sale ? fmtDate(r.last_sale) : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
