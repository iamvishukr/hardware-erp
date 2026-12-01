import { ItemForm } from "@/components/ItemForm";
import { PageHeader } from "@/components/ui";
import { requireOwnerPage } from "@/lib/auth";
import { itemCategories, listLocations } from "@/lib/data";

export const metadata = { title: "Add item" };

export default async function NewItemPage() {
  await requireOwnerPage();
  const [categories, locations] = await Promise.all([itemCategories(), listLocations()]);
  return (
    <div>
      <PageHeader title="Add item" subtitle="One item, many sizes. Each size keeps its own price and stock." />
      <ItemForm categories={categories} locations={locations} />
    </div>
  );
}
