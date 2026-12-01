import { redirect } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { requireUser } from "@/lib/auth";
import { getSettings, userCount } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if ((await userCount()) === 0) redirect("/setup");
  const user = await requireUser();
  const settings = await getSettings();
  return (
    <div className="min-h-screen md:flex">
      <Sidebar shopName={settings?.shop_name ?? "My shop"} userName={user.name} role={user.role} />
      <main className="min-w-0 flex-1 p-4 md:p-6 print:p-0">{children}</main>
    </div>
  );
}
