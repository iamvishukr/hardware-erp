"use server";

import { redirect } from "next/navigation";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { q1, tx } from "@/lib/db";
import { userCount } from "@/lib/data";
import { loadSample } from "@/lib/sample";
import { stateFromGstin } from "@/lib/states";

export type FormState = { error?: string; ok?: string } | undefined;

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function setupAction(_prev: FormState, fd: FormData): Promise<FormState> {
  if ((await userCount()) > 0) return { error: "Setup is already done. Please log in." };

  const shopName = s(fd, "shop_name");
  const gstin = s(fd, "gstin").toUpperCase();
  const stateCode = s(fd, "state_code") || stateFromGstin(gstin) || "27";
  const prefix = s(fd, "invoice_prefix").toUpperCase() || "HW";
  const name = s(fd, "name");
  const username = s(fd, "username").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const sample = fd.get("sample") === "on";

  if (!shopName) return { error: "Shop name is required." };
  if (!/^[A-Z0-9]{1,5}$/.test(prefix)) return { error: "Bill prefix: 1 to 5 letters or numbers." };
  if (gstin && !/^\d{2}[A-Z0-9]{13}$/.test(gstin)) return { error: "GSTIN should be 15 characters." };
  if (!name || !username) return { error: "Owner name and username are required." };
  if (password.length < 6) return { error: "Password must be at least 6 characters." };

  const userId = await tx(async (t) => {
    await t.q(
      `INSERT INTO settings (id, shop_name, address, phone, gstin, state_code, upi_id, invoice_prefix)
       VALUES (1, $1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET shop_name = EXCLUDED.shop_name, address = EXCLUDED.address,
         phone = EXCLUDED.phone, gstin = EXCLUDED.gstin, state_code = EXCLUDED.state_code,
         upi_id = EXCLUDED.upi_id, invoice_prefix = EXCLUDED.invoice_prefix`,
      [shopName, s(fd, "address") || null, s(fd, "phone") || null, gstin || null, stateCode, s(fd, "upi_id") || null, prefix],
    );
    await t.q("INSERT INTO locations (name) VALUES ('Shop'), ('Godown') ON CONFLICT (name) DO NOTHING");
    const u = await t.q1<{ id: number }>(
      "INSERT INTO users (name, username, password_hash, role) VALUES ($1, $2, $3, 'owner') RETURNING id",
      [name, username, hashPassword(password)],
    );
    if (sample) await loadSample(t, u!.id);
    return u!.id;
  });

  await createSession(userId);
  redirect("/");
}

export async function loginAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const username = s(fd, "username").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const user = await q1<{ id: number; password_hash: string; active: boolean }>(
    "SELECT id, password_hash, active FROM users WHERE username = $1",
    [username],
  );
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    return { error: "Wrong username or password." };
  }
  await createSession(user.id);
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
