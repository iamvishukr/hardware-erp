"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveItem, type ItemInput, type VariantInput } from "@/app/actions/items";
import type { Location } from "@/lib/data";
import { GST_RATES } from "@/lib/gst";

const UNITS = ["pcs", "m", "ft", "kg", "bag", "box", "ltr", "set", "pair", "roll", "coil", "sheet"];

type VRow = Omit<VariantInput, "sale_price" | "contractor_price" | "purchase_price" | "reorder_level" | "opening_qty"> & {
  key: string;
  sale_price: string;
  contractor_price: string;
  purchase_price: string;
  reorder_level: string;
  opening_qty: string;
};

const blank = (): VRow => ({
  key: Math.random().toString(36).slice(2),
  name: "",
  sku: "",
  sale_price: "",
  contractor_price: "",
  purchase_price: "",
  reorder_level: "",
  rack: "",
  active: true,
  opening_qty: "",
});

export function ItemForm({
  initial,
  categories,
  locations,
}: {
  initial?: ItemInput;
  categories: string[];
  locations: Location[];
}) {
  const router = useRouter();
  const isNew = !initial?.id;
  const [item, setItem] = useState({
    name: initial?.name ?? "",
    category: initial?.category ?? "",
    brand: initial?.brand ?? "",
    hsn: initial?.hsn ?? "",
    gst_rate: String(initial?.gst_rate ?? 18),
    unit: initial?.unit ?? "pcs",
    alt_unit: initial?.alt_unit ?? "",
    alt_factor: initial?.alt_factor ? String(initial.alt_factor) : "",
    active: initial?.active ?? true,
  });
  const [rows, setRows] = useState<VRow[]>(
    initial?.variants.length
      ? initial.variants.map((v) => ({
          ...v,
          key: String(v.id),
          sale_price: String(v.sale_price ?? ""),
          contractor_price: v.contractor_price === null ? "" : String(v.contractor_price),
          purchase_price: String(v.purchase_price ?? ""),
          reorder_level: String(v.reorder_level ?? ""),
          opening_qty: "",
        }))
      : [blank()],
  );
  const [openingLoc, setOpeningLoc] = useState(String(locations[0]?.id ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const setRow = (key: string, patch: Partial<VRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const submit = () => {
    setError(null);
    start(async () => {
      const r = await saveItem({
        id: initial?.id,
        ...item,
        gst_rate: Number(item.gst_rate),
        alt_factor: item.alt_factor ? Number(item.alt_factor) : null,
        opening_location_id: Number(openingLoc) || undefined,
        variants: rows.map((v) => ({
          id: v.id,
          name: v.name,
          sku: v.sku,
          sale_price: Number(v.sale_price) || 0,
          contractor_price: v.contractor_price === "" ? null : Number(v.contractor_price),
          purchase_price: Number(v.purchase_price) || 0,
          reorder_level: Number(v.reorder_level) || 0,
          rack: v.rack,
          active: v.active,
          opening_qty: Number(v.opening_qty) || 0,
        })),
      });
      if (r.ok) {
        router.push("/items");
        router.refresh();
      } else setError(r.error);
    });
  };

  return (
    <div className="space-y-4">
      <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block sm:col-span-2">
          <span className="label">Item name *</span>
          <input className="input" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })}
            placeholder="e.g. GI Pipe Class B (6 m)" autoFocus={isNew} />
        </label>
        <label className="block">
          <span className="label">Category</span>
          <input className="input" list="cats" value={item.category}
            onChange={(e) => setItem({ ...item, category: e.target.value })} placeholder="Pipes & Fittings" />
          <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="block">
          <span className="label">Brand</span>
          <input className="input" value={item.brand} onChange={(e) => setItem({ ...item, brand: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">HSN code</span>
          <input className="input" value={item.hsn} inputMode="numeric"
            onChange={(e) => setItem({ ...item, hsn: e.target.value })} placeholder="e.g. 7306" />
        </label>
        <label className="block">
          <span className="label">GST rate</span>
          <select className="input" value={item.gst_rate} onChange={(e) => setItem({ ...item, gst_rate: e.target.value })}>
            {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Base unit (stock is kept in this)</span>
          <input className="input" list="units" value={item.unit} onChange={(e) => setItem({ ...item, unit: e.target.value })} />
          <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="label">Bulk unit</span>
            <input className="input" list="units" value={item.alt_unit} placeholder="coil / box"
              onChange={(e) => setItem({ ...item, alt_unit: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">{item.unit || "units"} per bulk</span>
            <input className="input" inputMode="decimal" value={item.alt_factor} placeholder="90"
              onChange={(e) => setItem({ ...item, alt_factor: e.target.value })} disabled={!item.alt_unit} />
          </label>
        </div>
        {!isNew && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={item.active} onChange={(e) => setItem({ ...item, active: e.target.checked })} />
            Item is active (shows in billing)
          </label>
        )}
      </section>

      <section className="card p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-medium">Sizes / variants</h2>
            <p className="text-xs text-slate-500">
              Prices are per {item.unit || "base unit"}. Leave the size blank if the item has only one variant.
            </p>
          </div>
          {isNew && (
            <label className="flex items-center gap-2 text-sm">
              Opening stock goes to
              <select className="input w-auto" value={openingLoc} onChange={(e) => setOpeningLoc(e.target.value)}>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="tbl min-w-[900px]">
            <thead>
              <tr>
                <th>Size / variant</th>
                <th>Barcode / SKU</th>
                <th>Sale price</th>
                <th>Contractor price</th>
                <th>Purchase price</th>
                <th>Reorder at</th>
                <th>Rack</th>
                {isNew ? <th>Opening qty</th> : <th>Active</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td><input className="input" value={r.name} placeholder='3/4"' onChange={(e) => setRow(r.key, { name: e.target.value })} /></td>
                  <td><input className="input" value={r.sku} onChange={(e) => setRow(r.key, { sku: e.target.value })} /></td>
                  <td><input className="input" inputMode="decimal" value={r.sale_price} onChange={(e) => setRow(r.key, { sale_price: e.target.value })} /></td>
                  <td><input className="input" inputMode="decimal" value={r.contractor_price} placeholder="same" onChange={(e) => setRow(r.key, { contractor_price: e.target.value })} /></td>
                  <td><input className="input" inputMode="decimal" value={r.purchase_price} onChange={(e) => setRow(r.key, { purchase_price: e.target.value })} /></td>
                  <td><input className="input" inputMode="decimal" value={r.reorder_level} onChange={(e) => setRow(r.key, { reorder_level: e.target.value })} /></td>
                  <td><input className="input" value={r.rack} onChange={(e) => setRow(r.key, { rack: e.target.value })} /></td>
                  <td>
                    {isNew || !r.id ? (
                      <input className="input" inputMode="decimal" value={r.opening_qty} onChange={(e) => setRow(r.key, { opening_qty: e.target.value })} />
                    ) : (
                      <input type="checkbox" checked={r.active} onChange={(e) => setRow(r.key, { active: e.target.checked })} />
                    )}
                  </td>
                  <td>
                    {!r.id && rows.length > 1 && (
                      <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Remove row"
                        onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>✕</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-sm mt-2" onClick={() => setRows((rs) => [...rs, blank()])}>
          + Add another size
        </button>
        {!isNew && rows.some((r) => !r.id) && (
          <p className="mt-2 text-xs text-slate-500">
            Opening qty for new sizes goes to {locations[0]?.name}. Use Stock → Correct stock for anything else.
          </p>
        )}
      </section>

      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending} onClick={submit}>
          {pending ? "Saving..." : isNew ? "Save item" : "Save changes"}
        </button>
        <button className="btn" onClick={() => router.back()}>Cancel</button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
