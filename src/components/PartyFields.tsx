import { Field } from "@/components/ui";
import type { Party } from "@/lib/data";
import { STATES } from "@/lib/states";

export function PartyFields({ party, defaultKind }: { party?: Party | null; defaultKind?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {party && <input type="hidden" name="id" value={party.id} />}
      <Field label="Type *">
        <select name="kind" className="input" defaultValue={party?.kind ?? defaultKind ?? "contractor"}>
          <option value="contractor">Contractor (plumber, electrician, builder)</option>
          <option value="customer">Customer</option>
          <option value="supplier">Supplier</option>
        </select>
      </Field>
      <Field label="Name *">
        <input name="name" className="input" required defaultValue={party?.name ?? ""} />
      </Field>
      <Field label="Phone (for WhatsApp)">
        <input name="phone" className="input" inputMode="tel" defaultValue={party?.phone ?? ""} />
      </Field>
      <Field label="GSTIN">
        <input name="gstin" className="input uppercase" maxLength={15} defaultValue={party?.gstin ?? ""} />
      </Field>
      <Field label="State">
        <select name="state_code" className="input" defaultValue={party?.state_code ?? ""}>
          <option value="">Same as shop / from GSTIN</option>
          {STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
        </select>
      </Field>
      <Field label="Price list">
        <select name="price_tier" className="input" defaultValue={party?.price_tier ?? ""}>
          <option value="">Auto (contractor rate for contractors)</option>
          <option value="retail">Retail rate</option>
          <option value="contractor">Contractor rate</option>
        </select>
      </Field>
      <Field label="Credit limit (₹)" hint="0 = no limit warning">
        <input name="credit_limit" className="input" inputMode="decimal" defaultValue={party?.credit_limit ?? 0} />
      </Field>
      {!party && (
        <Field label="Opening balance (₹)" hint="Old udhaar from your diary. For suppliers: amount you owe them.">
          <input name="opening" className="input" inputMode="decimal" defaultValue="0" />
        </Field>
      )}
      <Field label="Address / site" className="sm:col-span-2">
        <input name="address" className="input" defaultValue={party?.address ?? ""} />
      </Field>
    </div>
  );
}
