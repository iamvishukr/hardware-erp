import Link from "next/link";
import { PurchaseForm } from "@/components/PurchaseForm";
import { PageHeader } from "@/components/ui";
import { requireOwnerPage } from "@/lib/auth";
import { getSettings, listLocations, listParties, listPickerVariants } from "@/lib/data";
import { todayISO } from "@/lib/format";

export const metadata = { title: "Add purchase" };

export default async function NewPurchasePage() {
  await requireOwnerPage();
  const [suppliers, locations, variants, settings] = await Promise.all([
    listParties("supplier"),
    listLocations(),
    listPickerVariants(),
    getSettings(),
  ]);
  return (
    <div>
      <PageHeader
        title="Add purchase (supplier bill)"
        subtitle="Stock goes up, supplier balance is updated, and purchase prices are refreshed."
        actions={<Link href="/parties/new?kind=supplier" className="btn">Add supplier</Link>}
      />
      <PurchaseForm
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name, state_code: s.state_code, balance: s.balance }))}
        locations={locations}
        variants={variants}
        shopState={settings?.state_code ?? "27"}
        today={todayISO()}
      />
    </div>
  );
}
