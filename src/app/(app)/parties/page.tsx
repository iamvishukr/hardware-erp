import Link from "next/link";
import { Empty, KindBadge, PageHeader, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getSettings, listParties } from "@/lib/data";
import { fmtDate, inr, whatsappLink } from "@/lib/format";
import { reminderText } from "@/lib/reminder";

export const metadata = { title: "Udhaar & parties" };

export default async function PartiesPage({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const kind = ["customer", "contractor", "supplier"].includes(sp.kind ?? "") ? sp.kind : undefined;
  const [parties, settings] = await Promise.all([listParties(kind), getSettings()]);
  const term = (sp.q ?? "").toLowerCase();
  const rows = parties
    .filter((p) => !term || p.name.toLowerCase().includes(term) || (p.phone ?? "").includes(term))
    .filter((p) => user.role === "owner" || p.kind !== "supplier");
  const receivable = rows.filter((p) => p.balance > 0).reduce((a, p) => a + p.balance, 0);
  const payable = rows.filter((p) => p.balance < 0).reduce((a, p) => a - p.balance, 0);

  const tabs = [
    { key: "all", label: "All", href: "/parties" },
    { key: "contractor", label: "Contractors", href: "/parties?kind=contractor" },
    { key: "customer", label: "Customers", href: "/parties?kind=customer" },
    ...(user.role === "owner" ? [{ key: "supplier", label: "Suppliers", href: "/parties?kind=supplier" }] : []),
  ];

  return (
    <div>
      <PageHeader
        title="Udhaar & parties"
        subtitle={`To collect ${inr(receivable)}${user.role === "owner" ? ` · to pay ${inr(payable)}` : ""}`}
        actions={<Link href={`/parties/new${kind ? `?kind=${kind}` : ""}`} className="btn btn-primary">Add party</Link>}
      />
      <Tabs items={tabs} active={kind ?? "all"} />
      <form className="mb-3 flex gap-2">
        {kind && <input type="hidden" name="kind" value={kind} />}
        <input name="q" defaultValue={sp.q ?? ""} className="input max-w-sm" placeholder="Search name or phone" />
        <button className="btn">Search</button>
      </form>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <Empty>No parties yet.</Empty>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Phone</th>
                <th>Last entry</th>
                <th className="num">Balance</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/parties/${p.id}`} className="font-medium text-brand-700">{p.name}</Link>
                    {p.credit_limit > 0 && p.balance > p.credit_limit && (
                      <span className="badge ml-2 bg-red-50 text-red-700">over limit</span>
                    )}
                  </td>
                  <td><KindBadge kind={p.kind} /></td>
                  <td>{p.phone ?? "-"}</td>
                  <td className="text-slate-500">{p.last_entry ? fmtDate(p.last_entry) : "-"}</td>
                  <td className={`num font-medium ${p.balance > 0 ? "text-amber-700" : p.balance < 0 ? "text-purple-700" : ""}`}>
                    {p.balance === 0 ? "-" : inr(Math.abs(p.balance))}
                    {p.balance !== 0 && (
                      <div className="text-xs font-normal text-slate-500">{p.balance > 0 ? "to collect" : "to pay"}</div>
                    )}
                  </td>
                  <td className="text-right">
                    {p.balance > 0 && (
                      <a
                        className="btn btn-sm"
                        target="_blank"
                        rel="noreferrer"
                        href={whatsappLink(p.phone, reminderText(p.name, p.balance, settings?.shop_name ?? "", settings?.upi_id ?? null))}
                      >
                        WhatsApp reminder
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
