"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { createInvoice } from "@/app/actions/billing";
import { ItemSearch, variantName, type ItemSearchHandle } from "@/components/ItemSearch";
import type { Location, PickerVariant } from "@/lib/data";
import { inr, qty as fmtQty, r2, r3, upiLink } from "@/lib/format";
import { calcLine, calcTotals } from "@/lib/gst";
import { STATES, stateFromGstin } from "@/lib/states";

export type BillParty = {
  id: number;
  name: string;
  kind: string;
  phone: string | null;
  gstin: string | null;
  state_code: string | null;
  price_tier: string;
  credit_limit: number;
  balance: number;
};

type Line = { key: string; v: PickerVariant; qty: string; unit: string; rate: string; disc: string };
type Mode = "cash" | "upi" | "card" | "bank" | "credit";

const MODES: { key: Mode; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "upi", label: "UPI" },
  { key: "card", label: "Card" },
  { key: "credit", label: "Udhaar" },
];

const factorOf = (v: PickerVariant, unit: string) => (unit === v.alt_unit && v.alt_factor ? Number(v.alt_factor) : 1);

const tierOf = (party: { price_tier: string } | null, newKind: string) =>
  party?.price_tier ?? (newKind === "contractor" ? "contractor" : "retail");

const priceFor = (v: PickerVariant, tier: string) =>
  tier === "contractor" && v.contractor_price !== null && v.contractor_price !== undefined
    ? Number(v.contractor_price)
    : Number(v.sale_price);

export function BillForm({
  settings,
  locations,
  variants,
  parties,
  today,
  canBackdate,
}: {
  settings: { state_code: string; upi_id: string | null; shop_name: string };
  locations: Location[];
  variants: PickerVariant[];
  parties: BillParty[];
  today: string;
  canBackdate: boolean;
}) {
  const router = useRouter();
  const search = useRef<ItemSearchHandle>(null);
  const [partyId, setPartyId] = useState("");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custGstin, setCustGstin] = useState("");
  const [saveParty, setSaveParty] = useState<"" | "customer" | "contractor">("");
  const [pos, setPos] = useState(settings.state_code);
  const [locationId, setLocationId] = useState(String(locations[0]?.id ?? ""));
  const [inclusive, setInclusive] = useState(true);
  const [date, setDate] = useState(today);
  const [lines, setLines] = useState<Line[]>([]);
  const [mode, setMode] = useState<Mode>("cash");
  const [paidText, setPaidText] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<{ key: string; url: string } | null>(null);
  const [pending, start] = useTransition();

  const party = parties.find((p) => String(p.id) === partyId) ?? null;
  const tier = tierOf(party, saveParty);
  const basePrice = (v: PickerVariant) => priceFor(v, tier);

  // When the customer (and so the price list) changes, re-price the lines already added.
  const repriceFor = (nextTier: string) =>
    setLines((ls) => ls.map((l) => ({ ...l, rate: String(r2(priceFor(l.v, nextTier) * factorOf(l.v, l.unit))) })));

  useEffect(() => {
    search.current?.focus();
  }, []);

  const interState = pos !== settings.state_code;
  const calcInputs = lines.map((l) => ({
    qty: Number(l.qty) || 0,
    rate: Number(l.rate) || 0,
    discountPct: Number(l.disc) || 0,
    gstRate: Number(l.v.gst_rate),
  }));
  const totals = calcTotals(calcInputs, inclusive, interState);
  const paid = paidText === null ? (mode === "credit" ? 0 : totals.total) : Math.min(Number(paidText) || 0, totals.total);
  const due = r2(totals.total - paid);

  const upiAmount = mode === "upi" ? paid : 0;
  const qrKey = settings.upi_id && upiAmount > 0 ? `${settings.upi_id}|${upiAmount}` : null;
  useEffect(() => {
    if (!qrKey || !settings.upi_id) return;
    let live = true;
    QRCode.toDataURL(upiLink(settings.upi_id, settings.shop_name, upiAmount, "Hardware bill"), { margin: 1, width: 180 })
      .then((url) => live && setQr({ key: qrKey, url }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [qrKey, settings.upi_id, settings.shop_name, upiAmount]);
  const qrUrl = qr && qr.key === qrKey ? qr.url : null;

  const addVariant = (v: PickerVariant) => {
    setError(null);
    setLines((ls) => {
      const i = ls.findIndex((l) => l.v.id === v.id && l.unit === v.unit);
      if (i >= 0) {
        const next = [...ls];
        next[i] = { ...next[i], qty: String(r3((Number(next[i].qty) || 0) + 1)) };
        return next;
      }
      return [
        ...ls,
        { key: `${v.id}-${Date.now()}`, v, qty: "1", unit: v.unit, rate: String(basePrice(v)), disc: "" },
      ];
    });
  };

  const update = (key: string, patch: Partial<Line>) =>
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.unit && patch.unit !== l.unit) {
          next.rate = String(r2(basePrice(l.v) * factorOf(l.v, patch.unit)));
        }
        return next;
      }),
    );

  const creditWarning =
    party && party.credit_limit > 0 && due > 0 && party.balance + due > party.credit_limit
      ? `Credit limit ${inr(party.credit_limit)} will be crossed (current udhaar ${inr(party.balance)}).`
      : null;

  const save = () => {
    setError(null);
    if (!lines.length) {
      setError("Add at least one item.");
      return;
    }
    start(async () => {
      const r = await createInvoice({
        date,
        party_id: party ? party.id : null,
        customer_name: party ? "" : custName,
        customer_phone: party ? "" : custPhone,
        customer_gstin: party ? "" : custGstin,
        place_of_supply: pos,
        location_id: Number(locationId),
        inclusive,
        payment_mode: mode === "credit" ? "cash" : mode,
        paid,
        notes,
        new_party_kind: !party && saveParty ? saveParty : null,
        lines: lines.map((l) => ({
          variant_id: l.v.id,
          qty: Number(l.qty) || 0,
          unit: l.unit,
          rate: Number(l.rate) || 0,
          discount_pct: Number(l.disc) || 0,
        })),
      });
      if (r.ok) router.push(`/invoices/${r.id}?new=1`);
      else setError(r.error);
    });
  };

  // Keyboard: F2 or Ctrl+Enter saves the bill.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block sm:col-span-2">
            <span className="label">Customer / contractor</span>
            <select
              className="input"
              value={partyId}
              onChange={(e) => {
                setPartyId(e.target.value);
                const p = parties.find((x) => String(x.id) === e.target.value) ?? null;
                setPos(p?.state_code || settings.state_code);
                setPaidText(null);
                repriceFor(tierOf(p, saveParty));
              }}
            >
              <option value="">Walk-in customer (cash)</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.kind}
                  {p.balance > 0 ? ` · udhaar ${inr(p.balance)}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Sell from</span>
            <select className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Bill date</span>
            <input
              type="date"
              className="input"
              value={date}
              max={today}
              disabled={!canBackdate}
              onChange={(e) => setDate(e.target.value || today)}
            />
          </label>

          {!party && (
            <>
              <label className="block">
                <span className="label">Name (optional)</span>
                <input className="input" value={custName} onChange={(e) => setCustName(e.target.value)} />
              </label>
              <label className="block">
                <span className="label">Phone</span>
                <input className="input" inputMode="tel" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} />
              </label>
              <label className="block">
                <span className="label">GSTIN (for B2B bill)</span>
                <input
                  className="input uppercase"
                  maxLength={15}
                  value={custGstin}
                  onChange={(e) => {
                    const g = e.target.value.toUpperCase();
                    setCustGstin(g);
                    const st = stateFromGstin(g);
                    if (st && g.length >= 2) setPos(st);
                  }}
                />
              </label>
              <label className="block">
                <span className="label">Save as new party</span>
                <select
                  className="input"
                  value={saveParty}
                  onChange={(e) => {
                    const k = e.target.value as "" | "customer" | "contractor";
                    setSaveParty(k);
                    repriceFor(tierOf(null, k));
                  }}
                >
                  <option value="">No, one-time bill</option>
                  <option value="customer">Yes, as customer</option>
                  <option value="contractor">Yes, as contractor</option>
                </select>
              </label>
            </>
          )}

          <label className="block sm:col-span-2">
            <span className="label">Place of supply</span>
            <select className="input" value={pos} onChange={(e) => setPos(e.target.value)}>
              {STATES.map((s) => (
                <option key={s.code} value={s.code}>{s.code} - {s.name}</option>
              ))}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} />
            Rates include GST (MRP-style counter prices)
          </label>
        </section>

        <section className="card p-4">
          <ItemSearch
            ref={search}
            variants={variants}
            onPick={addVariant}
            priceOf={basePrice}
            stockAt={locationId}
          />
          <div className="mt-3 overflow-x-auto">
            <table className="tbl min-w-[760px] table-fixed">
              <thead>
                <tr>
                  <th className="w-8">#</th>
                  <th>Item</th>
                  <th className="w-20">Qty</th>
                  <th className="w-24">Unit</th>
                  <th className="w-24">Rate</th>
                  <th className="w-16">Disc %</th>
                  <th className="w-14 num">GST</th>
                  <th className="w-28 num">Amount</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      Search above and press Enter to add items. F2 saves the bill.
                    </td>
                  </tr>
                )}
                {lines.map((l, i) => {
                  const c = calcLine(calcInputs[i], inclusive);
                  const baseQty = (Number(l.qty) || 0) * factorOf(l.v, l.unit);
                  const stock = Number(l.v.stock?.[locationId] ?? 0);
                  return (
                    <tr key={l.key}>
                      <td className="text-slate-400">{i + 1}</td>
                      <td>
                        <div className="font-medium">{variantName(l.v)}</div>
                        <div className={`text-xs ${baseQty > stock ? "text-amber-700" : "text-slate-500"}`}>
                          {baseQty > stock ? "Low stock: " : "In stock: "}
                          {fmtQty(stock)} {l.v.unit} here
                          {l.v.alt_unit ? ` · 1 ${l.v.alt_unit} = ${fmtQty(l.v.alt_factor)} ${l.v.unit}` : ""}
                        </div>
                      </td>
                      <td>
                        <input
                          className="input"
                          inputMode="decimal"
                          value={l.qty}
                          onChange={(e) => update(l.key, { qty: e.target.value })}
                          onFocus={(e) => e.target.select()}
                        />
                      </td>
                      <td>
                        {l.v.alt_unit ? (
                          <select className="input" value={l.unit} onChange={(e) => update(l.key, { unit: e.target.value })}>
                            <option value={l.v.unit}>{l.v.unit}</option>
                            <option value={l.v.alt_unit}>{l.v.alt_unit}</option>
                          </select>
                        ) : (
                          <span className="text-sm text-slate-600">{l.v.unit}</span>
                        )}
                      </td>
                      <td>
                        <input
                          className="input"
                          inputMode="decimal"
                          value={l.rate}
                          onChange={(e) => update(l.key, { rate: e.target.value })}
                          onFocus={(e) => e.target.select()}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          inputMode="decimal"
                          value={l.disc}
                          placeholder="0"
                          onChange={(e) => update(l.key, { disc: e.target.value })}
                        />
                      </td>
                      <td className="num text-slate-500">{Number(l.v.gst_rate)}%</td>
                      <td className="num font-medium">{inr(c.amount)}</td>
                      <td>
                        <button
                          type="button"
                          aria-label="Remove line"
                          className="text-slate-400 hover:text-red-600"
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <section className="card space-y-1.5 p-4 text-sm">
          <Row label="Taxable value" value={inr(totals.taxable)} />
          {interState ? (
            <Row label="IGST" value={inr(totals.igst)} />
          ) : (
            <>
              <Row label="CGST" value={inr(totals.cgst)} />
              <Row label="SGST" value={inr(totals.sgst)} />
            </>
          )}
          <Row label="Round off" value={inr(totals.roundOff)} />
          <div className="flex items-baseline justify-between border-t border-slate-200 pt-2">
            <span className="font-medium">Total</span>
            <span className="text-2xl font-semibold tabular-nums">{inr(totals.total)}</span>
          </div>
        </section>

        <section className="card space-y-3 p-4">
          <div className="grid grid-cols-4 gap-1">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  setMode(m.key);
                  setPaidText(null);
                }}
                className={`rounded-md border px-2 py-2 text-sm font-medium ${
                  mode === m.key ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {mode !== "credit" && (
            <label className="block">
              <span className="label">Amount received now</span>
              <input
                className="input"
                inputMode="decimal"
                value={paidText ?? String(totals.total)}
                onChange={(e) => setPaidText(e.target.value)}
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-slate-600">Udhaar (balance due)</span>
            <span className={`font-semibold tabular-nums ${due > 0 ? "text-amber-700" : "text-slate-900"}`}>{inr(due)}</span>
          </div>
          {due > 0 && !party && !saveParty && (
            <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">
              For udhaar, pick a saved party or choose &quot;Save as new party&quot; with a name.
            </p>
          )}
          {creditWarning && <p className="rounded bg-red-50 p-2 text-xs text-red-700">{creditWarning}</p>}
          {qrUrl && (
            <div className="flex flex-col items-center rounded border border-slate-200 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt="UPI QR code" className="h-40 w-40" />
              <span className="text-xs text-slate-500">Scan to pay {inr(upiAmount)} via UPI</span>
            </div>
          )}
          <input className="input" placeholder="Note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button type="button" className="btn btn-primary w-full py-2.5 text-base" disabled={pending} onClick={save}>
            {pending ? "Saving..." : "Save bill (F2)"}
          </button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </section>
      </aside>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-600">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
