import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { InvoiceActions } from "@/components/InvoiceActions";
import { requireUser } from "@/lib/auth";
import { getInvoice, getSettings } from "@/lib/data";
import { amountInWords, fmtDate, inr, qty, r2, upiLink, whatsappLink } from "@/lib/format";
import { stateName } from "@/lib/states";

export const metadata = { title: "Bill" };

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ format?: string; new?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const data = await getInvoice(Number(id));
  const settings = await getSettings();
  if (!data || !settings) notFound();
  const { inv, lines, party } = data;
  const thermal = sp.format === "thermal";
  const interState = inv.place_of_supply !== settings.state_code;
  const due = r2(inv.total - inv.paid);
  const buyerName = party?.name ?? inv.customer_name ?? "Walk-in customer";
  const buyerGstin = party?.gstin ?? inv.customer_gstin;
  const buyerPhone = party?.phone ?? inv.customer_phone;
  const cancelled = inv.status === "cancelled";

  const qr =
    settings.upi_id && due > 0 && !cancelled
      ? await QRCode.toDataURL(upiLink(settings.upi_id, settings.shop_name, due, inv.number), { margin: 1, width: 160 })
      : null;

  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const l of lines) {
    const cur = byRate.get(l.gst_rate) ?? { taxable: 0, tax: 0 };
    cur.taxable = r2(cur.taxable + l.taxable);
    cur.tax = r2(cur.tax + l.tax);
    byRate.set(l.gst_rate, cur);
  }

  const waText =
    `Namaste ${buyerName},\n${settings.shop_name}\nBill ${inv.number} dated ${fmtDate(inv.date)}\n` +
    lines.map((l) => `- ${l.description}: ${qty(l.qty)} ${l.unit} = ${inr(l.amount)}`).join("\n") +
    `\nTotal: ${inr(inv.total)}` +
    (due > 0 ? `\nBaaki (due): ${inr(due)}` + (settings.upi_id ? `\nUPI: ${settings.upi_id}` : "") : "\nPaid in full. Dhanyavaad!");

  const docTitle = settings.gstin ? "Tax Invoice" : "Bill";

  return (
    <div>
      {sp.new && (
        <div className="mb-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800 print:hidden">
          Bill {inv.number} saved. Stock and udhaar are updated.
        </div>
      )}
      <InvoiceActions
        id={inv.id}
        whatsapp={whatsappLink(buyerPhone, waText)}
        canCancel={user.role === "owner" && !cancelled}
        thermalHref={`/invoices/${inv.id}?format=thermal`}
        a4Href={`/invoices/${inv.id}`}
        isThermal={thermal}
      />

      {thermal ? (
        <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-[11px] leading-snug text-black shadow print:shadow-none">
          <div className="text-center">
            <div className="text-sm font-bold">{settings.shop_name}</div>
            {settings.address && <div>{settings.address}</div>}
            {settings.phone && <div>Ph: {settings.phone}</div>}
            {settings.gstin && <div>GSTIN: {settings.gstin}</div>}
            <div className="mt-1 font-bold">{cancelled ? "CANCELLED" : docTitle.toUpperCase()}</div>
          </div>
          <div className="mt-1 border-y border-dashed border-black py-1">
            <div>No: {inv.number}</div>
            <div>Date: {fmtDate(inv.date)}</div>
            <div>To: {buyerName}</div>
            {buyerGstin && <div>GSTIN: {buyerGstin}</div>}
          </div>
          {lines.map((l) => (
            <div key={l.id} className="mt-1">
              <div>{l.description}</div>
              <div className="flex justify-between">
                <span>
                  {qty(l.qty)} {l.unit} x {r2(l.rate)}
                  {l.discount_pct ? ` -${l.discount_pct}%` : ""}
                </span>
                <span>{r2(l.amount).toFixed(2)}</span>
              </div>
            </div>
          ))}
          <div className="mt-1 border-t border-dashed border-black pt-1">
            <div className="flex justify-between"><span>Taxable</span><span>{inv.taxable.toFixed(2)}</span></div>
            {interState ? (
              <div className="flex justify-between"><span>IGST</span><span>{inv.igst.toFixed(2)}</span></div>
            ) : (
              <>
                <div className="flex justify-between"><span>CGST</span><span>{inv.cgst.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>SGST</span><span>{inv.sgst.toFixed(2)}</span></div>
              </>
            )}
            <div className="flex justify-between"><span>Round off</span><span>{inv.round_off.toFixed(2)}</span></div>
            <div className="flex justify-between text-sm font-bold"><span>TOTAL</span><span>{inr(inv.total)}</span></div>
            <div className="flex justify-between"><span>Paid ({inv.payment_mode})</span><span>{inv.paid.toFixed(2)}</span></div>
            {due > 0 && <div className="flex justify-between font-bold"><span>Due</span><span>{due.toFixed(2)}</span></div>}
          </div>
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="UPI QR" className="mx-auto mt-2 h-28 w-28" />
          )}
          <div className="mt-2 text-center">Dhanyavaad! Phir padhariye.</div>
        </div>
      ) : (
        <div className="mx-auto max-w-4xl bg-white p-6 text-sm shadow print:max-w-none print:p-0 print:shadow-none">
          {cancelled && (
            <div className="mb-3 rounded border border-red-300 bg-red-50 p-2 text-center font-semibold text-red-700">
              CANCELLED
            </div>
          )}
          <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-3">
            <div>
              <div className="text-xl font-bold">{settings.shop_name}</div>
              {settings.address && <div className="text-slate-600">{settings.address}</div>}
              <div className="text-slate-600">
                {settings.phone && <>Ph: {settings.phone} · </>}State: {stateName(settings.state_code)} ({settings.state_code})
              </div>
              {settings.gstin && <div className="font-medium">GSTIN: {settings.gstin}</div>}
            </div>
            <div className="text-right">
              <div className="text-base font-semibold">{docTitle}</div>
              <div>No: <b>{inv.number}</b></div>
              <div>Date: {fmtDate(inv.date)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-b border-slate-300 py-3">
            <div>
              <div className="text-xs text-slate-500 uppercase">Bill to</div>
              <div className="font-medium">{buyerName}</div>
              {party?.address && <div className="text-slate-600">{party.address}</div>}
              {buyerPhone && <div className="text-slate-600">Ph: {buyerPhone}</div>}
              {buyerGstin && <div>GSTIN: {buyerGstin}</div>}
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500 uppercase">Place of supply</div>
              <div>{stateName(inv.place_of_supply)} ({inv.place_of_supply})</div>
              <div className="text-xs text-slate-500">Rates {inv.inclusive ? "include" : "exclude"} GST</div>
            </div>
          </div>

          <table className="mt-3 w-full border-collapse text-xs">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-50 text-left">
                <th className="p-1.5">#</th>
                <th className="p-1.5">Item</th>
                <th className="p-1.5">HSN</th>
                <th className="p-1.5 text-right">Qty</th>
                <th className="p-1.5 text-right">Rate</th>
                <th className="p-1.5 text-right">Disc</th>
                <th className="p-1.5 text-right">Taxable</th>
                <th className="p-1.5 text-right">GST</th>
                <th className="p-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id} className="border-b border-slate-200">
                  <td className="p-1.5">{i + 1}</td>
                  <td className="p-1.5">{l.description}</td>
                  <td className="p-1.5">{l.hsn}</td>
                  <td className="p-1.5 text-right">{qty(l.qty)} {l.unit}</td>
                  <td className="p-1.5 text-right">{r2(l.rate).toFixed(2)}</td>
                  <td className="p-1.5 text-right">{l.discount_pct ? `${l.discount_pct}%` : "-"}</td>
                  <td className="p-1.5 text-right">{l.taxable.toFixed(2)}</td>
                  <td className="p-1.5 text-right">{l.gst_rate}%</td>
                  <td className="p-1.5 text-right">{l.amount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-3 grid grid-cols-2 gap-6">
            <div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-left">
                    <th className="py-1">GST %</th>
                    <th className="py-1 text-right">Taxable</th>
                    {interState ? <th className="py-1 text-right">IGST</th> : (
                      <>
                        <th className="py-1 text-right">CGST</th>
                        <th className="py-1 text-right">SGST</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {[...byRate.entries()].map(([rate, v]) => (
                    <tr key={rate}>
                      <td className="py-0.5">{rate}%</td>
                      <td className="py-0.5 text-right">{v.taxable.toFixed(2)}</td>
                      {interState ? <td className="py-0.5 text-right">{v.tax.toFixed(2)}</td> : (
                        <>
                          <td className="py-0.5 text-right">{r2(v.tax / 2).toFixed(2)}</td>
                          <td className="py-0.5 text-right">{r2(v.tax - r2(v.tax / 2)).toFixed(2)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 text-xs">
                <span className="text-slate-500">Amount in words: </span>
                {amountInWords(inv.total)}
              </div>
              {qr && (
                <div className="mt-3 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr} alt="UPI QR" className="h-24 w-24" />
                  <div className="text-xs text-slate-600">
                    Scan to pay balance {inr(due)}
                    <br />UPI: {settings.upi_id}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Line label="Taxable value" value={inv.taxable} />
              {interState ? <Line label="IGST" value={inv.igst} /> : (
                <>
                  <Line label="CGST" value={inv.cgst} />
                  <Line label="SGST" value={inv.sgst} />
                </>
              )}
              <Line label="Round off" value={inv.round_off} />
              <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold">
                <span>Total</span>
                <span>{inr(inv.total)}</span>
              </div>
              <Line label={`Paid (${inv.payment_mode})`} value={inv.paid} />
              {due > 0 && (
                <div className="flex justify-between font-semibold text-amber-700">
                  <span>Balance due</span>
                  <span>{inr(due)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="mt-8 flex items-end justify-between text-xs text-slate-500">
            <div className="max-w-sm whitespace-pre-line">{settings.terms || "Goods once sold will be exchanged only with bill."}</div>
            <div className="text-right">
              <div className="mb-8">For {settings.shop_name}</div>
              <div>Authorised signatory</div>
            </div>
          </div>
          {inv.notes && <div className="mt-3 text-xs">Note: {inv.notes}</div>}
          <div className="mt-2 text-[10px] text-slate-400 print:hidden">
            Billed by {inv.created_by_name ?? "-"} from {inv.location_name}
          </div>
        </div>
      )}
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-600">{label}</span>
      <span className="tabular-nums">{inr(value)}</span>
    </div>
  );
}
