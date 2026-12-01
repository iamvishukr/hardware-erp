import { redirect } from "next/navigation";
import { setupAction } from "@/app/actions/auth";
import { StateForm } from "@/components/StateForm";
import { Field } from "@/components/ui";
import { userCount } from "@/lib/data";
import { STATES } from "@/lib/states";

export const metadata = { title: "Shop setup" };

export default async function SetupPage() {
  if ((await userCount()) > 0) redirect("/login");
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6">
        <div className="text-sm font-semibold text-brand-700">Hardware ERP</div>
        <h1 className="mt-1 text-2xl font-semibold">Apni dukaan set karein</h1>
        <p className="mt-1 text-sm text-slate-500">One-time setup. You can change all of this later in Settings.</p>
      </div>
      <StateForm action={setupAction} submitLabel="Start using the ERP" className="card space-y-5 p-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <h2 className="font-medium sm:col-span-2">Shop details</h2>
          <Field label="Shop name *" className="sm:col-span-2">
            <input name="shop_name" className="input" required placeholder="e.g. Shree Ganesh Hardware" />
          </Field>
          <Field label="GSTIN" hint="15 characters. Leave blank if not registered.">
            <input name="gstin" className="input uppercase" maxLength={15} />
          </Field>
          <Field label="State (for GST)">
            <select name="state_code" className="input" defaultValue="27">
              {STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Phone">
            <input name="phone" className="input" inputMode="tel" />
          </Field>
          <Field label="UPI ID" hint="Shown as a QR code on bills, e.g. shopname@okhdfcbank">
            <input name="upi_id" className="input" />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <input name="address" className="input" />
          </Field>
          <Field label="Bill number prefix" hint="Bills will be numbered like HW/26-27/0001">
            <input name="invoice_prefix" className="input uppercase" defaultValue="HW" maxLength={5} />
          </Field>
        </section>
        <section className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <h2 className="font-medium sm:col-span-3">Owner login</h2>
          <Field label="Your name *">
            <input name="name" className="input" required />
          </Field>
          <Field label="Username *">
            <input name="username" className="input lowercase" required autoComplete="username" />
          </Field>
          <Field label="Password *" hint="At least 6 characters">
            <input name="password" type="password" className="input" required minLength={6} autoComplete="new-password" />
          </Field>
        </section>
        <label className="flex items-start gap-2 rounded-md bg-brand-50 p-3 text-sm">
          <input type="checkbox" name="sample" defaultChecked className="mt-0.5" />
          <span>
            <b>Load sample items</b> (GI and PVC pipes, wire, cement, screws, paint) with stock and two contractors, so
            you can try billing right away.
          </span>
        </label>
      </StateForm>
    </main>
  );
}
