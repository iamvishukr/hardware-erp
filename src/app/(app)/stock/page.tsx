import { adjustStock, transferStock } from "@/app/actions/manage";
import { StateForm } from "@/components/StateForm";
import { Field, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { listLocations, listPickerVariants, type PickerVariant } from "@/lib/data";
import { fmtDate, qty } from "@/lib/format";

export const metadata = { title: "Stock" };

const KIND_LABEL: Record<string, string> = {
  opening: "Opening",
  sale: "Sale",
  purchase: "Purchase",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  adjust: "Correction",
  cancel: "Bill cancelled",
};

function VariantSelect({ variants, name = "variant_id" }: { variants: PickerVariant[]; name?: string }) {
  const groups = new Map<string, PickerVariant[]>();
  for (const v of variants) groups.set(v.item_name, [...(groups.get(v.item_name) ?? []), v]);
  return (
    <select name={name} className="input" required defaultValue="">
      <option value="" disabled>Choose item...</option>
      {[...groups.entries()].map(([item, vs]) => (
        <optgroup key={item} label={item}>
          {vs.map((v) => (
            <option key={v.id} value={v.id}>
              {v.variant_name ? `${item} ${v.variant_name}` : item} (stock {qty(v.total)} {v.unit})
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export default async function StockPage() {
  const user = await requireUser();
  const [variants, locations, moves] = await Promise.all([
    listPickerVariants(),
    listLocations(),
    q<{ id: number; created_at: string; kind: string; qty: number; note: string | null; label: string; unit: string;
      location: string; user_name: string | null }>(
      `SELECT m.id, m.created_at::text, m.kind, m.qty, m.note, i.name || CASE WHEN v.name <> '' THEN ' ' || v.name ELSE '' END AS label,
              i.unit, l.name AS location, u.name AS user_name
         FROM stock_moves m JOIN variants v ON v.id = m.variant_id JOIN items i ON i.id = v.item_id
         JOIN locations l ON l.id = m.location_id LEFT JOIN users u ON u.id = m.created_by
        WHERE m.kind IN ('transfer_in', 'transfer_out', 'adjust', 'opening', 'purchase')
        ORDER BY m.id DESC LIMIT 25`,
    ),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader title="Stock" subtitle="Move stock between shop and godown, or correct it after a physical count." />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-3 font-medium">Move stock (transfer)</h2>
          <StateForm action={transferStock} submitLabel="Move stock" className="space-y-3" resetOnOk>
            <Field label="Item"><VariantSelect variants={variants} /></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="From">
                <select name="from" className="input" defaultValue={locations.at(-1)?.id}>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              <Field label="To">
                <select name="to" className="input" defaultValue={locations[0]?.id}>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              <Field label="Qty (base unit)">
                <input name="qty" className="input" inputMode="decimal" required />
              </Field>
            </div>
            <Field label="Note"><input name="note" className="input" placeholder="optional" /></Field>
          </StateForm>
        </section>

        {user.role === "owner" && (
          <section className="card p-4">
            <h2 className="mb-1 font-medium">Correct stock (physical count)</h2>
            <p className="mb-3 text-xs text-slate-500">
              Enter what you actually counted. The system records the difference with your reason.
            </p>
            <StateForm action={adjustStock} submitLabel="Save count" className="space-y-3" resetOnOk>
              <Field label="Item"><VariantSelect variants={variants} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Location">
                  <select name="location_id" className="input">
                    {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </Field>
                <Field label="Counted qty (base unit)">
                  <input name="counted" className="input" inputMode="decimal" required />
                </Field>
              </div>
              <Field label="Reason">
                <input name="reason" className="input" required placeholder="Physical count / damaged / lost" />
              </Field>
            </StateForm>
          </section>
        )}
      </div>

      <section className="card overflow-x-auto">
        <h2 className="border-b border-slate-100 px-4 py-3 font-medium">Recent stock entries</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>When</th>
              <th>Item</th>
              <th>Location</th>
              <th>Type</th>
              <th className="num">Qty</th>
              <th>Note / by</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m) => (
              <tr key={m.id}>
                <td className="text-xs text-slate-500">{fmtDate(m.created_at.slice(0, 10))}</td>
                <td>{m.label}</td>
                <td>{m.location}</td>
                <td>{KIND_LABEL[m.kind] ?? m.kind}</td>
                <td className={`num ${m.qty < 0 ? "text-red-700" : "text-green-700"}`}>
                  {m.qty > 0 ? "+" : ""}{qty(m.qty)} {m.unit}
                </td>
                <td className="text-xs text-slate-500">{[m.note, m.user_name].filter(Boolean).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
