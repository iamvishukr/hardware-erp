import { BillForm, type BillParty } from "@/components/BillForm";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getSettings, listLocations, listParties, listPickerVariants } from "@/lib/data";
import { todayISO } from "@/lib/format";

export const metadata = { title: "New bill" };

export default async function BillingPage() {
  const user = await requireUser();
  const [settings, locations, variants, parties] = await Promise.all([
    getSettings(),
    listLocations(),
    listPickerVariants(),
    listParties(),
  ]);
  const billParties: BillParty[] = parties
    .filter((p) => p.kind !== "supplier")
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      phone: p.phone,
      gstin: p.gstin,
      state_code: p.state_code,
      price_tier: p.price_tier,
      credit_limit: Number(p.credit_limit),
      balance: Number(p.balance),
    }));
  // Staff never see purchase prices in the browser.
  const safeVariants = user.role === "owner" ? variants : variants.map((v) => ({ ...v, purchase_price: 0 }));

  return (
    <div>
      <PageHeader title="New bill" subtitle="Search items by name or size. Enter adds, F2 saves." />
      <BillForm
        settings={{
          state_code: settings?.state_code ?? "27",
          upi_id: settings?.upi_id ?? null,
          shop_name: settings?.shop_name ?? "",
        }}
        locations={locations}
        variants={safeVariants}
        parties={billParties}
        today={todayISO()}
        canBackdate={user.role === "owner"}
      />
    </div>
  );
}
