// Database schema. Every statement is idempotent so it can run on every cold start.
// Money is NUMERIC(14,2), quantities NUMERIC(14,3) in the item's base unit.
// Stock and party balances are never stored as a single number: they are the sum
// of append-only rows in stock_moves and party_ledger.

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  shop_name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  gstin TEXT,
  state_code TEXT NOT NULL DEFAULT '27',
  upi_id TEXT,
  invoice_prefix TEXT NOT NULL DEFAULT 'HW',
  terms TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS locations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,
  brand TEXT,
  hsn TEXT,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18,
  unit TEXT NOT NULL DEFAULT 'pcs',
  alt_unit TEXT,
  alt_factor NUMERIC(14,3),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS variants (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  sku TEXT,
  sale_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  contractor_price NUMERIC(14,2),
  purchase_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  reorder_level NUMERIC(14,3) NOT NULL DEFAULT 0,
  rack TEXT,
  active BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS variants_item_idx ON variants(item_id);
CREATE UNIQUE INDEX IF NOT EXISTS variants_sku_uniq ON variants(sku) WHERE sku IS NOT NULL AND sku <> '';

CREATE TABLE IF NOT EXISTS parties (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('customer', 'contractor', 'supplier')),
  name TEXT NOT NULL,
  phone TEXT,
  gstin TEXT,
  state_code TEXT,
  address TEXT,
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
  price_tier TEXT NOT NULL DEFAULT 'retail' CHECK (price_tier IN ('retail', 'contractor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  date DATE NOT NULL,
  party_id INT REFERENCES parties(id),
  customer_name TEXT,
  customer_phone TEXT,
  customer_gstin TEXT,
  place_of_supply TEXT NOT NULL,
  location_id INT NOT NULL REFERENCES locations(id),
  inclusive BOOLEAN NOT NULL DEFAULT true,
  taxable NUMERIC(14,2) NOT NULL,
  cgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst NUMERIC(14,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(14,2) NOT NULL DEFAULT 0,
  total NUMERIC(14,2) NOT NULL,
  paid NUMERIC(14,2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoices_date_idx ON invoices(date);
CREATE INDEX IF NOT EXISTS invoices_party_idx ON invoices(party_id);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  variant_id INT NOT NULL REFERENCES variants(id),
  description TEXT NOT NULL,
  hsn TEXT,
  qty NUMERIC(14,3) NOT NULL,
  unit TEXT NOT NULL,
  base_qty NUMERIC(14,3) NOT NULL,
  rate NUMERIC(14,2) NOT NULL,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5,2) NOT NULL,
  taxable NUMERIC(14,2) NOT NULL,
  tax NUMERIC(14,2) NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS invoice_lines_invoice_idx ON invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS invoice_lines_variant_idx ON invoice_lines(variant_id);

CREATE TABLE IF NOT EXISTS purchases (
  id SERIAL PRIMARY KEY,
  supplier_id INT NOT NULL REFERENCES parties(id),
  bill_no TEXT,
  date DATE NOT NULL,
  location_id INT NOT NULL REFERENCES locations(id),
  taxable NUMERIC(14,2) NOT NULL,
  cgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst NUMERIC(14,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(14,2) NOT NULL DEFAULT 0,
  total NUMERIC(14,2) NOT NULL,
  paid NUMERIC(14,2) NOT NULL DEFAULT 0,
  payment_mode TEXT,
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchases_date_idx ON purchases(date);

CREATE TABLE IF NOT EXISTS purchase_lines (
  id SERIAL PRIMARY KEY,
  purchase_id INT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  variant_id INT NOT NULL REFERENCES variants(id),
  description TEXT NOT NULL,
  hsn TEXT,
  qty NUMERIC(14,3) NOT NULL,
  unit TEXT NOT NULL,
  base_qty NUMERIC(14,3) NOT NULL,
  rate NUMERIC(14,2) NOT NULL,
  gst_rate NUMERIC(5,2) NOT NULL,
  taxable NUMERIC(14,2) NOT NULL,
  tax NUMERIC(14,2) NOT NULL,
  amount NUMERIC(14,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_moves (
  id BIGSERIAL PRIMARY KEY,
  variant_id INT NOT NULL REFERENCES variants(id),
  location_id INT NOT NULL REFERENCES locations(id),
  qty NUMERIC(14,3) NOT NULL,
  kind TEXT NOT NULL,
  ref_type TEXT,
  ref_id INT,
  rate NUMERIC(14,2),
  note TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_moves_variant_idx ON stock_moves(variant_id, location_id);

CREATE TABLE IF NOT EXISTS party_ledger (
  id BIGSERIAL PRIMARY KEY,
  party_id INT NOT NULL REFERENCES parties(id),
  date DATE NOT NULL,
  kind TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  mode TEXT,
  ref_type TEXT,
  ref_id INT,
  note TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS party_ledger_party_idx ON party_ledger(party_id);

CREATE TABLE IF NOT EXISTS counters (
  key TEXT PRIMARY KEY,
  value INT NOT NULL
);
`;
