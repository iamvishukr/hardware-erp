"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionUser, hashPassword, verifyPassword } from "@/lib/auth";
import { q, q1, tx } from "@/lib/db";
import { r2, r3, todayISO } from "@/lib/format";
import { stateFromGstin } from "@/lib/states";
import type { FormState } from "./auth";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const n = (fd: FormData, k: string) => Number(String(fd.get(k) ?? "").replace(/,/g, "")) || 0;
const err = (e: unknown): FormState => ({ error: e instanceof Error ? e.message : String(e) });

// ---------- Parties ----------

export async function saveParty(_prev: FormState, fd: FormData): Promise<FormState> {
  let id = Number(fd.get("id")) || 0;
  try {
    const user = await actionUser();
    const kind = s(fd, "kind");
    if (!["customer", "contractor", "supplier"].includes(kind)) return { error: "Choose a party type." };
    if (kind === "supplier" && user.role !== "owner") return { error: "Only the owner can manage suppliers." };
    const name = s(fd, "name");
    if (!name) return { error: "Name is required." };
    const gstin = s(fd, "gstin").toUpperCase();
    if (gstin && !/^\d{2}[A-Z0-9]{13}$/.test(gstin)) return { error: "GSTIN should be 15 characters." };
    const phone = s(fd, "phone").replace(/[^\d+]/g, "");
    const state = s(fd, "state_code") || stateFromGstin(gstin) || null;
    const tier = kind === "contractor" ? (s(fd, "price_tier") || "contractor") : s(fd, "price_tier") || "retail";
    const vals = [kind, name, phone || null, gstin || null, state, s(fd, "address") || null, r2(n(fd, "credit_limit")),
      tier === "contractor" ? "contractor" : "retail"];
    if (id) {
      await q(
        `UPDATE parties SET kind=$2, name=$3, phone=$4, gstin=$5, state_code=$6, address=$7, credit_limit=$8, price_tier=$9
          WHERE id=$1`,
        [id, ...vals],
      );
    } else {
      id = await tx(async (t) => {
        const row = await t.q1<{ id: number }>(
          `INSERT INTO parties (kind, name, phone, gstin, state_code, address, credit_limit, price_tier)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          vals,
        );
        const opening = r2(n(fd, "opening"));
        if (opening !== 0) {
          // Customers/contractors: positive = they owe us. Suppliers: positive = we owe them.
          const signed = kind === "supplier" ? -Math.abs(opening) : opening;
          await t.q(
            `INSERT INTO party_ledger (party_id, date, kind, amount, note, created_by)
             VALUES ($1,$2,'opening',$3,'Opening balance',$4)`,
            [row!.id, todayISO(), signed, user.id],
          );
        }
        return row!.id;
      });
    }
    revalidatePath("/", "layout");
  } catch (e) {
    return err(e);
  }
  redirect(`/parties/${id}`);
}

export async function recordPayment(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const direction = s(fd, "direction");
    const user = await actionUser(direction === "out");
    const partyId = Number(fd.get("party_id"));
    const amount = r2(n(fd, "amount"));
    if (!(amount > 0)) return { error: "Enter an amount above 0." };
    const mode = s(fd, "mode") || "cash";
    const date = s(fd, "date") || todayISO();
    const party = await q1("SELECT id FROM parties WHERE id = $1", [partyId]);
    if (!party) return { error: "Party not found." };
    await q(
      `INSERT INTO party_ledger (party_id, date, kind, amount, mode, note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [partyId, date, direction === "out" ? "payment_out" : "payment_in", direction === "out" ? amount : -amount, mode,
        s(fd, "note") || null, user.id],
    );
    revalidatePath("/", "layout");
    return { ok: direction === "out" ? "Payment recorded." : "Payment received and saved." };
  } catch (e) {
    return err(e);
  }
}

// ---------- Stock ----------

async function currentStock(t: { q1: typeof q1 }, variantId: number, locationId: number): Promise<number> {
  const r = await t.q1<{ qty: number }>(
    "SELECT COALESCE(SUM(qty), 0) AS qty FROM stock_moves WHERE variant_id = $1 AND location_id = $2",
    [variantId, locationId],
  );
  return Number(r?.qty ?? 0);
}

export async function transferStock(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const user = await actionUser();
    const variantId = Number(fd.get("variant_id"));
    const from = Number(fd.get("from"));
    const to = Number(fd.get("to"));
    const qty = r3(n(fd, "qty"));
    if (!variantId) return { error: "Choose an item." };
    if (from === to) return { error: "From and To must be different." };
    if (!(qty > 0)) return { error: "Enter a quantity above 0." };
    await tx(async (t) => {
      const have = await currentStock(t, variantId, from);
      if (have < qty) throw new Error(`Only ${have} in stock at the source location.`);
      const note = s(fd, "note") || null;
      await t.q(
        `INSERT INTO stock_moves (variant_id, location_id, qty, kind, note, created_by) VALUES
         ($1,$2,$3,'transfer_out',$5,$6), ($1,$4,$7,'transfer_in',$5,$6)`,
        [variantId, from, -qty, to, note, user.id, qty],
      );
    });
    revalidatePath("/", "layout");
    return { ok: "Stock moved." };
  } catch (e) {
    return err(e);
  }
}

export async function adjustStock(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const user = await actionUser(true);
    const variantId = Number(fd.get("variant_id"));
    const loc = Number(fd.get("location_id"));
    const counted = r3(n(fd, "counted"));
    const reason = s(fd, "reason");
    if (!variantId || !loc) return { error: "Choose an item and location." };
    if (counted < 0) return { error: "Counted quantity cannot be negative." };
    if (!reason) return { error: "Write a reason (e.g. physical count, damaged, lost)." };
    let delta = 0;
    await tx(async (t) => {
      const have = await currentStock(t, variantId, loc);
      delta = r3(counted - have);
      if (delta === 0) return;
      await t.q(
        `INSERT INTO stock_moves (variant_id, location_id, qty, kind, note, created_by)
         VALUES ($1,$2,$3,'adjust',$4,$5)`,
        [variantId, loc, delta, reason, user.id],
      );
    });
    revalidatePath("/", "layout");
    return { ok: delta === 0 ? "Stock already matches. Nothing changed." : `Stock corrected by ${delta > 0 ? "+" : ""}${delta}.` };
  } catch (e) {
    return err(e);
  }
}

// ---------- Settings & users ----------

export async function saveSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await actionUser(true);
    const gstin = s(fd, "gstin").toUpperCase();
    const prefix = s(fd, "invoice_prefix").toUpperCase() || "HW";
    if (!s(fd, "shop_name")) return { error: "Shop name is required." };
    if (!/^[A-Z0-9]{1,5}$/.test(prefix)) return { error: "Bill prefix: 1 to 5 letters or numbers." };
    if (gstin && !/^\d{2}[A-Z0-9]{13}$/.test(gstin)) return { error: "GSTIN should be 15 characters." };
    await q(
      `UPDATE settings SET shop_name=$1, address=$2, phone=$3, gstin=$4, state_code=$5, upi_id=$6, invoice_prefix=$7, terms=$8
        WHERE id = 1`,
      [s(fd, "shop_name"), s(fd, "address") || null, s(fd, "phone") || null, gstin || null,
        s(fd, "state_code") || stateFromGstin(gstin) || "27", s(fd, "upi_id") || null, prefix, s(fd, "terms") || null],
    );
    revalidatePath("/", "layout");
    return { ok: "Saved." };
  } catch (e) {
    return err(e);
  }
}

export async function addUser(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await actionUser(true);
    const name = s(fd, "name");
    const username = s(fd, "username").toLowerCase();
    const password = String(fd.get("password") ?? "");
    const role = s(fd, "role") === "owner" ? "owner" : "staff";
    if (!name || !username) return { error: "Name and username are required." };
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return { error: "Username: 3-30 letters, numbers, dot, dash." };
    if (password.length < 6) return { error: "Password must be at least 6 characters." };
    const exists = await q1("SELECT id FROM users WHERE username = $1", [username]);
    if (exists) return { error: "That username is taken." };
    await q("INSERT INTO users (name, username, password_hash, role) VALUES ($1,$2,$3,$4)", [
      name, username, hashPassword(password), role,
    ]);
    revalidatePath("/settings");
    return { ok: `Login created for ${name}.` };
  } catch (e) {
    return err(e);
  }
}

export async function setUserActive(userId: number, active: boolean): Promise<void> {
  const me = await actionUser(true);
  if (me.id === userId) throw new Error("You cannot switch off your own login.");
  await q("UPDATE users SET active = $2 WHERE id = $1", [userId, active]);
  revalidatePath("/settings");
}

export async function changePassword(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const me = await actionUser();
    const row = await q1<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [me.id]);
    if (!row || !verifyPassword(String(fd.get("current") ?? ""), row.password_hash)) {
      return { error: "Current password is wrong." };
    }
    const next = String(fd.get("next") ?? "");
    if (next.length < 6) return { error: "New password must be at least 6 characters." };
    await q("UPDATE users SET password_hash = $2 WHERE id = $1", [me.id, hashPassword(next)]);
    return { ok: "Password changed." };
  } catch (e) {
    return err(e);
  }
}

export async function addLocation(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await actionUser(true);
    const name = s(fd, "name");
    if (!name) return { error: "Enter a location name." };
    await q("INSERT INTO locations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
    revalidatePath("/", "layout");
    return { ok: `${name} added.` };
  } catch (e) {
    return err(e);
  }
}
