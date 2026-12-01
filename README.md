# Hardware ERP

Billing, stock, udhaar (credit) and GST for Indian hardware shops: pipes, fittings, wire, paint, cement, tools.

## What it does

- **Fast billing counter**: type `gi 3/4` or `wire red`, or scan a barcode; Enter adds, F2 saves. Cash, UPI (QR on screen), card or udhaar. A4 and 80 mm thermal print, WhatsApp share.
- **Items with sizes and units**: one item, many variants (size, gauge, shade), each with its own price and stock. Buy in a bulk unit and sell loose (1 coil = 90 m, 1 box = 100 pcs).
- **Retail and contractor price lists**: contractors automatically get contractor rates.
- **Udhaar khaata**: dated ledger per contractor/customer, credit limits, payments, WhatsApp reminders.
- **Shop and godown stock**: transfers, physical-count corrections with a reason, low-stock and dead-stock reports.
- **Purchases**: supplier bills add stock, update purchase prices and the supplier balance.
- **GST**: CGST/SGST or IGST from place of supply, HSN on every line, GST summary, B2B list, HSN summary, CSV exports for your CA. Bill numbers per financial year (`HW/26-27/0001`).
- **Owner and staff logins**: staff can bill, take payments and move stock; they cannot see purchase prices or profit, cancel bills, or open purchases and reports.

## Tech

Next.js 16 (App Router, server actions), React 19, Tailwind CSS 4, PostgreSQL via `pg`. Tables are created automatically on first run (`src/lib/schema.ts`). Stock and balances are never stored as a single number: they are sums of append-only rows in `stock_moves` and `party_ledger`, so every change has an audit trail.

## Run locally

```bash
npm install
cp .env.example .env.local   # set DATABASE_URL to any Postgres
npm run dev
```

Open http://localhost:3000. The first visit opens shop setup, with an option to load sample items.

## Deploy on Vercel

1. Import this repo in Vercel.
2. In the project, open **Storage**, add **Neon (Postgres)** and connect it. This sets `DATABASE_URL`.
3. Add `AUTH_SECRET` (any long random string) under Settings → Environment Variables.
4. Redeploy, then open the site to set up the shop.

## Not built yet

E-invoice (IRN) and e-way bill generation through a GSP, sales returns as separate credit notes (cancelling a bill reverses it fully), offline billing, multi-branch, and a mobile app.
