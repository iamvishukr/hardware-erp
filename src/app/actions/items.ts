"use server";

import { revalidatePath } from "next/cache";
import { actionUser } from "@/lib/auth";
import { q1, tx } from "@/lib/db";
import { GST_RATES } from "@/lib/gst";
import { r2, r3 } from "@/lib/format";
import { loadSample } from "@/lib/sample";

export type VariantInput = {
  id?: number;
  name: string;
  sku: string;
  sale_price: number;
  contractor_price: number | null;
  purchase_price: number;
  reorder_level: number;
  rack: string;
  active: boolean;
  opening_qty?: number;
};

export type ItemInput = {
  id?: number;
  name: string;
  category: string;
  brand: string;
  hsn: string;
  gst_rate: number;
  unit: string;
  alt_unit: string;
  alt_factor: number | null;
  active: boolean;
  opening_location_id?: number;
  variants: VariantInput[];
};

export type Result = { ok: true; id?: number } | { ok: false; error: string };

export async function saveItem(input: ItemInput): Promise<Result> {
  try {
    const user = await actionUser(true);
    const name = input.name.trim();
    if (!name) return { ok: false, error: "Item name is required." };
    if (!GST_RATES.includes(Number(input.gst_rate) as (typeof GST_RATES)[number])) {
      return { ok: false, error: "Choose a valid GST rate." };
    }
    const unit = input.unit.trim() || "pcs";
    const altUnit = input.alt_unit.trim();
    const altFactor = altUnit ? Number(input.alt_factor) : null;
    if (altUnit && !(altFactor && altFactor > 0)) {
      return { ok: false, error: `How many ${unit} are in 1 ${altUnit}? Enter a number above 0.` };
    }
    const variants = input.variants.filter((v) => v.name.trim() || v.sale_price || v.id);
    if (variants.length === 0) return { ok: false, error: "Add at least one size or variant." };
    const names = variants.map((v) => v.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) return { ok: false, error: "Two variants have the same name." };

    const id = await tx(async (t) => {
      let itemId = input.id;
      if (itemId) {
        await t.q(
          `UPDATE items SET name=$2, category=$3, brand=$4, hsn=$5, gst_rate=$6, unit=$7, alt_unit=$8, alt_factor=$9, active=$10
            WHERE id=$1`,
          [itemId, name, input.category.trim() || null, input.brand.trim() || null, input.hsn.trim() || null,
            input.gst_rate, unit, altUnit || null, altFactor, input.active],
        );
      } else {
        const row = await t.q1<{ id: number }>(
          `INSERT INTO items (name, category, brand, hsn, gst_rate, unit, alt_unit, alt_factor)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [name, input.category.trim() || null, input.brand.trim() || null, input.hsn.trim() || null,
            input.gst_rate, unit, altUnit || null, altFactor],
        );
        itemId = row!.id;
      }
      for (const v of variants) {
        const vals = [
          v.name.trim(), v.sku.trim() || null, r2(Number(v.sale_price) || 0),
          v.contractor_price === null || v.contractor_price === undefined || String(v.contractor_price) === ""
            ? null : r2(Number(v.contractor_price)),
          r2(Number(v.purchase_price) || 0), r3(Number(v.reorder_level) || 0), v.rack.trim() || null, v.active,
        ];
        if (v.id) {
          await t.q(
            `UPDATE variants SET name=$2, sku=$3, sale_price=$4, contractor_price=$5, purchase_price=$6,
                    reorder_level=$7, rack=$8, active=$9 WHERE id=$1 AND item_id=$10`,
            [v.id, ...vals, itemId],
          );
        } else {
          const row = await t.q1<{ id: number }>(
            `INSERT INTO variants (item_id, name, sku, sale_price, contractor_price, purchase_price, reorder_level, rack, active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [itemId, ...vals],
          );
          const open = r3(Number(v.opening_qty) || 0);
          if (open > 0 && input.opening_location_id) {
            await t.q(
              `INSERT INTO stock_moves (variant_id, location_id, qty, kind, rate, note, created_by)
               VALUES ($1,$2,$3,'opening',$4,'Opening stock',$5)`,
              [row!.id, input.opening_location_id, open, r2(Number(v.purchase_price) || 0), user.id],
            );
          }
        }
      }
      return itemId!;
    });
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("variants_sku_uniq")) return { ok: false, error: "That barcode/SKU is already used by another item." };
    return { ok: false, error: msg };
  }
}

export async function loadSampleData(): Promise<Result> {
  try {
    const user = await actionUser(true);
    const existing = await q1<{ n: number }>("SELECT COUNT(*)::int AS n FROM items");
    if ((existing?.n ?? 0) > 0) return { ok: false, error: "Sample data can only be loaded into an empty shop." };
    await tx((t) => loadSample(t, user.id));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
