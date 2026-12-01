"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPurchase } from "@/app/actions/billing";
import { ItemSearch, variantName } from "@/components/ItemSearch";
import type { Location, PickerVariant } from "@/lib/data";
import { inr, r2, r3 } from "@/lib/format";
import { calcLine, calcTotals } from "@/lib/gst";

type Supplier = { id: number; name: string; state_code: string | null; balance: number };
type Line = { key: string; v: PickerVariant; qty: string; unit: string; rate: string };

const factorOf = (v: PickerVariant, unit: string) => (unit === v.alt_unit && v.alt_factor ? Number(v.alt_factor) : 1);

export function PurchaseForm({
  suppliers,
  locations,
  variants,
  shopState,
  today,
}: {
  suppliers: Supplier[];
  locations: Location[];
  variants: PickerVariant[];
  shopState: string;
  today: string;
}) {
  const router = useRouter();
  const [supplierId, setSupplierId] = useState("");
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(today);
  const [locationId, setLocationId] = useState(String(locations.find((l) => l.name === "Godown")?.id ?? locations[0]?.id ?? ""));
  const [inclusive, setInclusive] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [mode, setMode] = useState<"cash" | "upi" | "bank">("bank");
  const [paid, setPaid] = useState("0");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const supplier = suppliers.find((s) => String(s.id) === supplierId);
  const interState = Boolean(supplier?.state_code && supplier.state_code !== shopState);
  const inputs = lines.map((l) => ({
    qty: Number(l.qty) || 0,
    rate: Number(l.rate) || 0,
    discountPct: 0,
    gstRate: Number(l.v.gst_rate),
  }));
  const totals = calcTotals(inputs, inclusive, interState);

  const add = (v: PickerVariant) =>
    setLines((ls) => {
      const i = ls.findIndex((l) => l.v.id === v.id);
      if (i >= 0) {
        const next = [...ls];
        next[i] = { ...next[i], qty: String(r3((Number(next[i].qty) || 0) + 1)) };
        return next;
      }
      return [...ls, { key: `${v.id}-${Date.now()}`, v, qty: "1", unit: v.unit, rate: String(v.purchase_price) }];
    });

  const update = (key: string, patch: Partial<Line>) =>
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.unit && patch.unit !== l.unit) {
          next.rate = String(r2((Number(l.rate) / factorOf(l.v, l.unit)) * factorOf(l.v, patch.unit)));
        }
        return next;
      }),
    );

  const save = () => {
    setError(null);
    if (!supplierId) return setError("Choose a supplier.");
    if (!lines.length) return setError("Add at least one item.");
    start(async () => {
      const r = await createPurchase({
        supplier_id: Number(supplierId),
        bill_no: billNo,
        date,
        location_id: Number(locationId),
        inclusive,
        payment_mode: mode,
        paid: Number(paid) || 0,
        notes,
        lines: lines.map((l) => ({
          variant_id: l.v.id,
          qty: Number(l.qty) || 0,
          unit: l.unit,
          rate: Number(l.rate) || 0,
          discount_pct: 0,
        })),
      });
      if (r.ok) router.push(`/purchases/${r.id}`);
      else setError(r.error);
    });
  };

  return (
    <div className="space-y-4">
      <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block sm:col-span-2">
          <span className="label">Supplier *</span>
          <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Choose supplier...</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.balance < 0 ? ` · you owe ${inr(-s.balance)}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Supplier bill no.</span>
          <input className="input" value={billNo} onChange={(e) => setBillNo(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Bill date</span>
          <input type="date" className="input" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
        </label>
        <label className="block">
          <span className="label">Receive into</span>
          <select className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} />
          Rates on supplier bill include GST
        </label>
      </section>

      <section className="card p-4">
        <ItemSearch variants={variants} onPick={add} priceOf={(v) => v.purchase_price} stockAt={locationId}
          placeholder="Search item to add from supplier bill" />
        <div className="mt-3 overflow-x-auto">
          <table className="tbl min-w-[640px]">
            <thead>
              <tr>
                <th>Item</th>
                <th className="w-24">Qty</th>
                <th className="w-28">Unit</th>
                <th className="w-28">Rate</th>
                <th className="w-16 num">GST</th>
                <th className="w-28 num">Amount</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-slate-500">Add items from the supplier&apos;s bill.</td></tr>
              )}
              {lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="font-medium">{variantName(l.v)}</td>
                  <td><input className="input" inputMode="decimal" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} /></td>
                  <td>
                    {l.v.alt_unit ? (
                      <select className="input" value={l.unit} onChange={(e) => update(l.key, { unit: e.target.value })}>
                        <option value={l.v.unit}>{l.v.unit}</option>
                        <option value={l.v.alt_unit}>{l.v.alt_unit}</option>
                      </select>
                    ) : (
                      <span className="text-sm">{l.v.unit}</span>
                    )}
                  </td>
                  <td><input className="input" inputMode="decimal" value={l.rate} onChange={(e) => update(l.key, { rate: e.target.value })} /></td>
                  <td className="num text-slate-500">{l.v.gst_rate}%</td>
                  <td className="num">{inr(calcLine(inputs[i], inclusive).amount)}</td>
                  <td>
                    <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Remove"
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="text-sm">
          <div>Taxable {inr(totals.taxable)}</div>
          <div className="text-slate-500">
            {interState ? `IGST ${inr(totals.igst)}` : `CGST ${inr(totals.cgst)} · SGST ${inr(totals.sgst)}`}
          </div>
          <div className="mt-1 text-lg font-semibold">Total {inr(totals.total)}</div>
        </div>
        <label className="block">
          <span className="label">Paid now (₹)</span>
          <input className="input" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />
          <button type="button" className="mt-1 text-xs text-brand-700" onClick={() => setPaid(String(totals.total))}>
            Paid in full
          </button>
        </label>
        <label className="block">
          <span className="label">Paid by</span>
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value as "cash" | "upi" | "bank")}>
            <option value="bank">Bank / cheque</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Note</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
          <button className="btn btn-primary" onClick={save} disabled={pending}>
            {pending ? "Saving..." : "Save purchase"}
          </button>
          <span className="text-sm text-slate-500">
            Stock goes up in {locations.find((l) => String(l.id) === locationId)?.name}; purchase price updates for each item.
          </span>
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </section>
    </div>
  );
}
