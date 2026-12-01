import { notFound } from "next/navigation";
import { ItemForm } from "@/components/ItemForm";
import { PageHeader } from "@/components/ui";
import { requireOwnerPage } from "@/lib/auth";
import { getItem, itemCategories, listLocations } from "@/lib/data";

export const metadata = { title: "Edit item" };

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerPage();
  const { id } = await params;
  const [data, categories, locations] = await Promise.all([getItem(Number(id)), itemCategories(), listLocations()]);
  if (!data) notFound();
  const { item, variants } = data;
  return (
    <div>
      <PageHeader title={`Edit ${item.name}`} />
      <ItemForm
        categories={categories}
        locations={locations}
        initial={{
          id: item.id,
          name: item.name,
          category: item.category ?? "",
          brand: item.brand ?? "",
          hsn: item.hsn ?? "",
          gst_rate: Number(item.gst_rate),
          unit: item.unit,
          alt_unit: item.alt_unit ?? "",
          alt_factor: item.alt_factor,
          active: item.active,
          variants: variants.map((v) => ({
            id: v.id,
            name: v.name,
            sku: v.sku ?? "",
            sale_price: v.sale_price,
            contractor_price: v.contractor_price,
            purchase_price: v.purchase_price,
            reorder_level: v.reorder_level,
            rack: v.rack ?? "",
            active: v.active,
          })),
        }}
      />
    </div>
  );
}
