"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/actions/auth";

type NavItem = { href: string; label: string; ownerOnly?: boolean; primary?: boolean };

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard" },
  { href: "/billing", label: "New bill", primary: true },
  { href: "/invoices", label: "Bills" },
  { href: "/parties", label: "Udhaar & parties" },
  { href: "/items", label: "Items" },
  { href: "/stock", label: "Stock" },
  { href: "/purchases", label: "Purchases", ownerOnly: true },
  { href: "/reports", label: "Reports & GST", ownerOnly: true },
  { href: "/settings", label: "Settings" },
];

export function Sidebar({ shopName, userName, role }: { shopName: string; userName: string; role: string }) {
  const path = usePathname();
  const items = NAV.filter((n) => !n.ownerOnly || role === "owner");
  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

  return (
    <aside className="border-b border-slate-800 bg-slate-900 text-slate-200 md:sticky md:top-0 md:flex md:h-screen md:w-56 md:shrink-0 md:flex-col md:border-r md:border-b-0 print:hidden">
      <div className="px-4 py-3 md:py-5">
        <div className="text-xs font-semibold tracking-wide text-brand-500 uppercase">Hardware ERP</div>
        <div className="truncate text-sm font-medium text-white">{shopName}</div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-visible md:pb-0">
        {items.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`shrink-0 rounded-md px-3 py-2 text-sm whitespace-nowrap transition ${
              n.primary
                ? "bg-brand-600 font-semibold text-white hover:bg-brand-700"
                : isActive(n.href)
                  ? "bg-slate-800 font-medium text-white"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
            } ${n.primary ? "md:my-1" : ""}`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="hidden border-t border-slate-800 px-4 py-3 text-xs md:block">
        <div className="truncate text-slate-300">{userName}</div>
        <div className="text-slate-500 capitalize">{role}</div>
        <form action={logoutAction}>
          <button className="mt-2 text-slate-400 underline hover:text-white">Log out</button>
        </form>
      </div>
    </aside>
  );
}
