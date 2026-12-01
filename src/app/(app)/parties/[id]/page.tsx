import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { recordPayment } from "@/app/actions/manage";
import { StateForm } from "@/components/StateForm";
import { Field, KindBadge, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getParty, getPartyLedger, getSettings } from "@/lib/data";
import { fmtDate, inr, todayISO, whatsappLink } from "@/lib/format";
import { reminderText } from "@/lib/reminder";
import { stateName } from "@/lib/states";

export const metadata = { title: "Party ledger" };

const KIND: Record<string, string> = {
  opening: "Opening balance",
  invoice: "Bill",
  payment_in: "Payment received",
  purchase: "Purchase bill",
  payment_out: "Payment made",
  invoice_cancel: "Bill cancelled",
  refund: "Refund",
};

export default async function PartyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const [party, ledger, settings] = await Promise.all([
    getParty(Number(id)),
    getPartyLedger(Number(id)),
    getSettings(),
  ]);
  if (!party) notFound();
  if (party.kind === "supplier" && user.role !== "owner") redirect("/parties");
  const isSupplier = party.kind === "supplier";
  const bal = party.balance;

  return (
    <div className="space-y-5">
      <PageHeader
        title={party.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <KindBadge kind={party.kind} />
            {party.phone && <span>{party.phone}</span>}
            {party.gstin && <span>GSTIN {party.gstin}</span>}
            {party.state_code && <span>{stateName(party.state_code)}</span>}
            <span>· {party.price_tier} rates</span>
          </span>
        }
        actions={
          <>
            {bal > 0 && (
              <a
                className="btn"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(party.phone, reminderText(party.name, bal, settings?.shop_name ?? "", settings?.upi_id ?? null))}
              >
                WhatsApp reminder
              </a>
            )}
            {!isSupplier && <Link className="btn" href="/billing">New bill</Link>}
            <Link className="btn" href={`/parties/${party.id}/edit`}>Edit</Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="card p-4">
              <div className="text-xs text-slate-500">{bal >= 0 ? "Udhaar to collect" : "You need to pay"}</div>
              <div className={`mt-1 text-2xl font-semibold ${bal > 0 ? "text-amber-700" : bal < 0 ? "text-purple-700" : ""}`}>
                {inr(Math.abs(bal))}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-500">Credit limit</div>
              <div className="mt-1 text-2xl font-semibold">{party.credit_limit > 0 ? inr(party.credit_limit) : "None"}</div>
              {party.credit_limit > 0 && bal > party.credit_limit && (
                <div className="text-xs text-red-600">Over limit by {inr(bal - party.credit_limit)}</div>
              )}
            </div>
          </div>

          <section className="card overflow-x-auto">
            <h2 className="border-b border-slate-100 px-4 py-3 font-medium">Khaata (ledger)</h2>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Entry</th>
                  <th className="num">{isSupplier ? "Paid / returned" : "Bill (+)"}</th>
                  <th className="num">{isSupplier ? "Bill (-)" : "Received (-)"}</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledger.length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-500">No entries yet.</td></tr>
                )}
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap">{fmtDate(l.date)}</td>
                    <td>
                      {KIND[l.kind] ?? l.kind}
                      {l.ref_type === "invoice" && l.ref_id ? (
                        <Link href={`/invoices/${l.ref_id}`} className="ml-1 text-brand-700">{l.ref_label}</Link>
                      ) : l.ref_label ? (
                        <span className="ml-1 text-slate-500">{l.ref_label}</span>
                      ) : null}
                      {(l.mode || l.note) && (
                        <div className="text-xs text-slate-500">{[l.mode?.toUpperCase(), l.note].filter(Boolean).join(" · ")}</div>
                      )}
                    </td>
                    <td className="num">{l.amount > 0 ? inr(l.amount) : ""}</td>
                    <td className="num">{l.amount < 0 ? inr(-l.amount) : ""}</td>
                    <td className="num font-medium">
                      {inr(Math.abs(l.running))}
                      <span className="ml-1 text-xs font-normal text-slate-500">{l.running > 0 ? "Dr" : l.running < 0 ? "Cr" : ""}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="space-y-4">
          {!isSupplier && (
            <section className="card p-4">
              <h2 className="mb-3 font-medium">Payment received</h2>
              <PaymentFields partyId={party.id} direction="in" />
            </section>
          )}
          {user.role === "owner" && (
            <section className="card p-4">
              <h2 className="mb-3 font-medium">{isSupplier ? "Pay supplier" : "Refund / pay back"}</h2>
              <PaymentFields partyId={party.id} direction="out" />
            </section>
          )}
          {party.address && (
            <section className="card p-4 text-sm">
              <div className="text-xs text-slate-500">Address / site</div>
              {party.address}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function PaymentFields({ partyId, direction }: { partyId: number; direction: "in" | "out" }) {
  return (
    <StateForm action={recordPayment} submitLabel={direction === "in" ? "Save payment" : "Save"} className="space-y-3" resetOnOk>
      <input type="hidden" name="party_id" value={partyId} />
      <input type="hidden" name="direction" value={direction} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount (₹)">
          <input name="amount" className="input" inputMode="decimal" required />
        </Field>
        <Field label="Mode">
          <select name="mode" className="input">
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="bank">Bank / cheque</option>
            <option value="card">Card</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date">
          <input name="date" type="date" className="input" defaultValue={todayISO()} max={todayISO()} />
        </Field>
        <Field label="Note">
          <input name="note" className="input" placeholder="Cheque no., site..." />
        </Field>
      </div>
    </StateForm>
  );
}
