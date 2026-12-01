import { logoutAction } from "@/app/actions/auth";
import { addLocation, addUser, changePassword, saveSettings } from "@/app/actions/manage";
import { LoadSampleButton } from "@/components/LoadSampleButton";
import { StateForm } from "@/components/StateForm";
import { UserToggle } from "@/components/UserToggle";
import { Field, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { getSettings, listLocations } from "@/lib/data";
import { STATES } from "@/lib/states";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const isOwner = user.role === "owner";
  const [settings, users, locations, items] = await Promise.all([
    getSettings(),
    isOwner ? q<{ id: number; name: string; username: string; role: string; active: boolean }>(
      "SELECT id, name, username, role, active FROM users ORDER BY id",
    ) : Promise.resolve([]),
    listLocations(),
    q1<{ n: number }>("SELECT COUNT(*)::int AS n FROM items"),
  ]);

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        title="Settings"
        actions={
          <form action={logoutAction}>
            <button className="btn">Log out ({user.username})</button>
          </form>
        }
      />

      {isOwner && settings && (
        <section className="card p-4">
          <h2 className="mb-3 font-medium">Shop details (printed on bills)</h2>
          <StateForm action={saveSettings} submitLabel="Save shop details" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Shop name"><input name="shop_name" className="input" defaultValue={settings.shop_name} required /></Field>
              <Field label="GSTIN"><input name="gstin" className="input uppercase" maxLength={15} defaultValue={settings.gstin ?? ""} /></Field>
              <Field label="State">
                <select name="state_code" className="input" defaultValue={settings.state_code}>
                  {STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
                </select>
              </Field>
              <Field label="Phone"><input name="phone" className="input" defaultValue={settings.phone ?? ""} /></Field>
              <Field label="UPI ID (QR on bills)"><input name="upi_id" className="input" defaultValue={settings.upi_id ?? ""} /></Field>
              <Field label="Bill number prefix" hint="Changes apply to new bills only">
                <input name="invoice_prefix" className="input uppercase" maxLength={5} defaultValue={settings.invoice_prefix} />
              </Field>
              <Field label="Address" className="sm:col-span-2"><input name="address" className="input" defaultValue={settings.address ?? ""} /></Field>
              <Field label="Terms printed at bill bottom" className="sm:col-span-2">
                <textarea name="terms" rows={2} className="input" defaultValue={settings.terms ?? ""}
                  placeholder="Goods once sold will be exchanged only with bill." />
              </Field>
            </div>
          </StateForm>
        </section>
      )}

      {isOwner && (
        <section className="card p-4">
          <h2 className="mb-3 font-medium">Staff logins</h2>
          <table className="tbl mb-4">
            <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th /></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td><td>{u.username}</td><td className="capitalize">{u.role}</td>
                  <td>{u.active ? "Active" : "Off"}</td>
                  <td className="text-right">{u.id !== user.id && <UserToggle id={u.id} active={u.active} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mb-3 text-xs text-slate-500">
            Staff can make bills, take payments and move stock. They cannot see purchase prices or profit, cancel bills,
            edit items, or open purchases, reports and suppliers.
          </p>
          <StateForm action={addUser} submitLabel="Add login" className="space-y-3" resetOnOk>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Name"><input name="name" className="input" required /></Field>
              <Field label="Username"><input name="username" className="input lowercase" required /></Field>
              <Field label="Password"><input name="password" type="password" className="input" required minLength={6} autoComplete="new-password" /></Field>
              <Field label="Role">
                <select name="role" className="input" defaultValue="staff">
                  <option value="staff">Staff</option>
                  <option value="owner">Owner</option>
                </select>
              </Field>
            </div>
          </StateForm>
        </section>
      )}

      {isOwner && (
        <section className="card p-4">
          <h2 className="mb-1 font-medium">Stock locations</h2>
          <p className="mb-3 text-sm text-slate-600">{locations.map((l) => l.name).join(", ")}</p>
          <StateForm action={addLocation} submitLabel="Add location" className="flex flex-wrap items-end gap-3" resetOnOk>
            <Field label="New location" className="min-w-56"><input name="name" className="input" placeholder="e.g. Godown 2" /></Field>
          </StateForm>
        </section>
      )}

      {isOwner && (items?.n ?? 0) === 0 && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="font-medium">Sample data</h2>
            <p className="text-sm text-slate-600">Load demo items, stock and parties into this empty shop.</p>
          </div>
          <LoadSampleButton />
        </section>
      )}

      <section className="card p-4">
        <h2 className="mb-3 font-medium">Change my password</h2>
        <StateForm action={changePassword} submitLabel="Change password" className="space-y-3" resetOnOk>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Current password"><input name="current" type="password" className="input" required autoComplete="current-password" /></Field>
            <Field label="New password"><input name="next" type="password" className="input" required minLength={6} autoComplete="new-password" /></Field>
          </div>
        </StateForm>
      </section>
    </div>
  );
}
