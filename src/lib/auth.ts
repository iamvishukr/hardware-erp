import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { connectionString, q1 } from "./db";

const COOKIE = "erp_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type SessionUser = {
  id: number;
  name: string;
  username: string;
  role: "owner" | "staff";
};

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const want = Buffer.from(hash, "hex");
  return want.length === test.length && crypto.timingSafeEqual(want, test);
}

function secret(): string {
  return (
    process.env.AUTH_SECRET ||
    crypto.createHash("sha256").update("hardware-erp:" + (connectionString() ?? "")).digest("hex")
  );
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export async function createSession(userId: number): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${userId}.${exp}`;
  const jar = await cookies();
  jar.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  const expected = sign(`${uid}.${exp}`);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  if (Number(exp) < Date.now() / 1000) return null;
  const user = await q1<SessionUser & { active: boolean }>(
    "SELECT id, name, username, role, active FROM users WHERE id = $1",
    [Number(uid)],
  );
  if (!user || !user.active) return null;
  return { id: user.id, name: user.name, username: user.username, role: user.role };
});

/** For pages: send to /login when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

/** For pages: only the owner may open this page. */
export async function requireOwnerPage(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "owner") redirect("/");
  return u;
}

/** For server actions: throws instead of redirecting. */
export async function actionUser(ownerOnly = false): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw new Error("Please log in again.");
  if (ownerOnly && u.role !== "owner") throw new Error("Only the owner can do this.");
  return u;
}
