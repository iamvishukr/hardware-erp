import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { databaseProblem, hasDatabase } from "@/lib/db";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Hardware ERP", template: "%s · Hardware ERP" },
  description: "Billing, stock, udhaar and GST for hardware shops",
};

export const viewport: Viewport = { themeColor: "#ea580c" };

function DatabaseProblem({ message }: { message: string }) {
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-2xl font-semibold">Database needs attention</h1>
      <p className="mt-3 text-slate-600">{message}</p>
    </main>
  );
}

function NoDatabase() {
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-2xl font-semibold">Database not connected yet</h1>
      <p className="mt-3 text-slate-600">
        The app is deployed, but it has no database. In Vercel, open this project, go to <b>Storage</b>, choose{" "}
        <b>Neon (Postgres)</b>, create a free database and connect it to this project. Then redeploy.
      </p>
      <p className="mt-3 text-sm text-slate-500">
        Running locally? Set <code className="rounded bg-slate-100 px-1">DATABASE_URL</code> in <code>.env.local</code>.
      </p>
    </main>
  );
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const problem = hasDatabase() ? await databaseProblem() : null;
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} antialiased`}>
      <body className="min-h-screen font-sans">
        {!hasDatabase() ? <NoDatabase /> : problem ? <DatabaseProblem message={problem} /> : children}
      </body>
    </html>
  );
}
