import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireOwnerPage } from "@/lib/auth";
import { getPurchase } from "@/lib/data";
import { fmtDate, inr, qty } from "@/lib/format";

export const metadata = { title: "Purchase" };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerPage();
  const { id } = await params;
  const data = await getPurchase(Number(id));
  if (!data) notFound();
  const { pu, lines } = data;
  return (
    <div className="max-w-4xl">
      <PageHeader
        title={`Purchase from ${pu.supplier_name}`}
        subtitle={`${pu.bill_no ? `Bill ${pu.bill_no} · ` : ""}${fmtDate(pu.date)} · into ${pu.location_name}`}
        actions={
          <>
            <Link className="btn" href={`/parties/${pu.supplier_id}`}>Supplier ledger</Link>
            <Link className="btn btn-primary" href="/purchases/new">Add another</Link>
          </>
        }
      />
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Item</th>
              <th>HSN</th>
              <th className="num">Qty</th>
              <th className="num">Rate</th>
              <th className="num">GST</th>
              <th className="num">Taxable</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td>{l.hsn ?? "-"}</td>
                <td className="num">{qty(l.qty)} {l.unit}</td>
                <td className="num">{inr(l.rate)}</td>
                <td className="num">{l.gst_rate}%</td>
                <td className="num">{inr(l.taxable)}</td>
                <td className="num">{inr(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-1 border-t border-slate-100 p-4 text-sm">
          <div className="flex justify-between"><span>Taxable</span><span>{inr(pu.taxable)}</span></div>
          {pu.igst > 0 ? (
            <div className="flex justify-between"><span>IGST</span><span>{inr(pu.igst)}</span></div>
          ) : (
            <div className="flex justify-between"><span>CGST + SGST</span><span>{inr(pu.cgst + pu.sgst)}</span></div>
          )}
          <div className="flex justify-between text-base font-semibold"><span>Total</span><span>{inr(pu.total)}</span></div>
          <div className="flex justify-between"><span>Paid</span><span>{inr(pu.paid)}</span></div>
          {pu.notes && <div className="text-slate-500">Note: {pu.notes}</div>}
        </div>
      </div>
    </div>
  );
}
