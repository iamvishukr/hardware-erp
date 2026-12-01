import Link from "next/link";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { itemCategories, listLocations, listPickerVariants } from "@/lib/data";
import { inr, qty } from "@/lib/format";

export const metadata = { title: "Items" };

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string }> }) {
  const user = await requireUser();
  const isOwner = user.role === "owner";
  const sp = await searchParams;
  const [variants, locations, categories] = await Promise.all([listPickerVariants(true), listLocations(), itemCategories()]);
  const tokens = (sp.q ?? "").toLowerCase().replace(/"/g, "").split(/\s+/).filter(Boolean);
  const rows = variants.filter((v) => {
    if (sp.cat && v.category !== sp.cat) return false;
    const hay = `${v.item_name} ${v.variant_name} ${v.sku ?? ""} ${v.brand ?? ""}`.toLowerCase().replace(/"/g, "");
    return tokens.every((t) => hay.includes(t));
  });
  const stockValue = rows.reduce((a, v) => a + Math.max(v.total, 0) * v.purchase_price, 0);

  return (
    <div>
      <PageHeader
        title="Items"
        subtitle={`${rows.length} sizes${isOwner ? ` · stock value ${inr(stockValue)} at purchase price` : ""}`}
        actions={isOwner && <Link href="/items/new" className="btn btn-primary">Add item</Link>}
      />
      <form className="card mb-4 flex flex-wrap items-end gap-3 p-3">
        <label className="min-w-56 flex-1">
          <span className="label">Search name, size, brand or barcode</span>
          <input name="q" defaultValue={sp.q ?? ""} className="input" />
        </label>
        <label>
          <span className="label">Category</span>
          <select name="cat" defaultValue={sp.cat ?? ""} className="input">
            <option value="">All</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <button className="btn">Filter</button>
      </form>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <Empty>No items found.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Item</th>
                <th>Size</th>
                <th>HSN · GST</th>
                <th className="num">Sale</th>
                <th className="num">Contractor</th>
                {isOwner && <th className="num">Purchase</th>}
                {locations.map((l) => <th key={l.id} className="num">{l.name}</th>)}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const low = v.reorder_level > 0 && v.total <= v.reorder_level;
                return (
                  <tr key={v.id}>
                    <td>
                      {isOwner ? (
                        <Link href={`/items/${v.item_id}`} className="font-medium text-brand-700">{v.item_name}</Link>
                      ) : (
                        <span className="font-medium">{v.item_name}</span>
                      )}
                      <div className="text-xs text-slate-500">{[v.brand, v.category].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td>
                      {v.variant_name || "-"}
                      {v.sku && <div className="text-xs text-slate-500">#{v.sku}</div>}
                    </td>
                    <td className="text-xs text-slate-600">{v.hsn ?? "-"} · {v.gst_rate}%</td>
                    <td className="num">
                      {inr(v.sale_price)}<span className="text-xs text-slate-400">/{v.unit}</span>
                    </td>
                    <td className="num">{v.contractor_price !== null ? inr(v.contractor_price) : "-"}</td>
                    {isOwner && <td className="num text-slate-600">{inr(v.purchase_price)}</td>}
                    {locations.map((l) => (
                      <td key={l.id} className="num">{qty(v.stock?.[String(l.id)] ?? 0)}</td>
                    ))}
                    <td className={`num font-medium ${low ? "text-red-700" : ""}`}>
                      {qty(v.total)} {v.unit}
                      {v.alt_unit && v.alt_factor ? (
                        <div className="text-xs font-normal text-slate-500">
                          = {qty(v.total / v.alt_factor)} {v.alt_unit}
                        </div>
                      ) : null}
                      {low && <div className="text-xs font-normal">Reorder</div>}
                    </td>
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
