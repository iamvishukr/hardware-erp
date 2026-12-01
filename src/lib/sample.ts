import type { Tx } from "./db";
import { addDays, r2, todayISO } from "./format";

// Sample catalogue for demos. Prices are illustrative, not market quotes.
type SampleVariant = {
  name: string;
  sale: number;
  contractor: number;
  reorder: number;
  shop: number;
  godown: number;
};
type SampleItem = {
  name: string;
  category: string;
  brand: string;
  hsn: string;
  gst: number;
  unit: string;
  alt_unit?: string;
  alt_factor?: number;
  variants: SampleVariant[];
};

const ITEMS: SampleItem[] = [
  {
    name: "GI Pipe Class B (6 m)", category: "Pipes & Fittings", brand: "Tata", hsn: "7306", gst: 18, unit: "pcs",
    variants: [
      { name: '1/2"', sale: 520, contractor: 495, reorder: 10, shop: 12, godown: 30 },
      { name: '3/4"', sale: 650, contractor: 620, reorder: 10, shop: 8, godown: 25 },
      { name: '1"', sale: 920, contractor: 880, reorder: 8, shop: 6, godown: 20 },
      { name: '1 1/4"', sale: 1180, contractor: 1130, reorder: 5, shop: 2, godown: 3 },
    ],
  },
  {
    name: "PVC Pipe 4 kg (6 m)", category: "Pipes & Fittings", brand: "Supreme", hsn: "3917", gst: 18, unit: "pcs",
    variants: [
      { name: '1/2"', sale: 160, contractor: 150, reorder: 15, shop: 20, godown: 40 },
      { name: '3/4"', sale: 210, contractor: 200, reorder: 15, shop: 18, godown: 30 },
      { name: '1"', sale: 290, contractor: 275, reorder: 10, shop: 9, godown: 0 },
    ],
  },
  {
    name: "GI Elbow", category: "Pipes & Fittings", brand: "Unik", hsn: "7307", gst: 18, unit: "pcs",
    alt_unit: "box", alt_factor: 25,
    variants: [
      { name: '1/2"', sale: 22, contractor: 20, reorder: 50, shop: 80, godown: 200 },
      { name: '3/4"', sale: 30, contractor: 28, reorder: 50, shop: 40, godown: 150 },
    ],
  },
  {
    name: "FR House Wire 1.5 sq mm", category: "Electrical", brand: "Polycab", hsn: "8544", gst: 18, unit: "m",
    alt_unit: "coil", alt_factor: 90,
    variants: [
      { name: "Red", sale: 28, contractor: 26, reorder: 180, shop: 270, godown: 450 },
      { name: "Black", sale: 28, contractor: 26, reorder: 180, shop: 90, godown: 0 },
    ],
  },
  {
    name: "FR House Wire 2.5 sq mm", category: "Electrical", brand: "Polycab", hsn: "8544", gst: 18, unit: "m",
    alt_unit: "coil", alt_factor: 90,
    variants: [{ name: "Red", sale: 44, contractor: 42, reorder: 180, shop: 180, godown: 270 }],
  },
  {
    name: "Cement OPC 53 (50 kg)", category: "Cement", brand: "UltraTech", hsn: "2523", gst: 18, unit: "bag",
    variants: [{ name: "", sale: 420, contractor: 405, reorder: 20, shop: 0, godown: 60 }],
  },
  {
    name: "Wood Screw", category: "Fasteners", brand: "Nettlefolds", hsn: "7318", gst: 18, unit: "pcs",
    alt_unit: "box", alt_factor: 100,
    variants: [
      { name: '1"', sale: 1.2, contractor: 1, reorder: 200, shop: 600, godown: 1000 },
      { name: '1 1/2"', sale: 1.6, contractor: 1.4, reorder: 200, shop: 150, godown: 0 },
    ],
  },
  {
    name: "Tractor Emulsion White", category: "Paint", brand: "Asian Paints", hsn: "3209", gst: 18, unit: "pcs",
    variants: [
      { name: "1 L", sale: 260, contractor: 245, reorder: 6, shop: 10, godown: 12 },
      { name: "4 L", sale: 980, contractor: 940, reorder: 4, shop: 5, godown: 8 },
      { name: "10 L", sale: 2300, contractor: 2210, reorder: 2, shop: 1, godown: 4 },
    ],
  },
  {
    name: "Claw Hammer 500 g", category: "Tools", brand: "Taparia", hsn: "8205", gst: 18, unit: "pcs",
    variants: [{ name: "", sale: 450, contractor: 430, reorder: 3, shop: 4, godown: 0 }],
  },
];

export async function loadSample(t: Tx, userId: number): Promise<void> {
  const locs = await t.q<{ id: number; name: string }>("SELECT id, name FROM locations ORDER BY id");
  const shop = locs.find((l) => l.name === "Shop")?.id ?? locs[0].id;
  const godown = locs.find((l) => l.name === "Godown")?.id ?? locs[locs.length - 1].id;

  for (const it of ITEMS) {
    const item = await t.q1<{ id: number }>(
      `INSERT INTO items (name, category, brand, hsn, gst_rate, unit, alt_unit, alt_factor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [it.name, it.category, it.brand, it.hsn, it.gst, it.unit, it.alt_unit ?? null, it.alt_factor ?? null],
    );
    for (const v of it.variants) {
      // Purchase price is stored without GST; keep roughly a 20% margin on the ex-GST sale price.
      const purchase = r2((v.sale / (1 + it.gst / 100)) * 0.8);
      const row = await t.q1<{ id: number }>(
        `INSERT INTO variants (item_id, name, sale_price, contractor_price, purchase_price, reorder_level)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [item!.id, v.name, v.sale, v.contractor, purchase, v.reorder],
      );
      for (const [loc, qty] of [
        [shop, v.shop],
        [godown, v.godown],
      ] as const) {
        if (qty > 0) {
          await t.q(
            `INSERT INTO stock_moves (variant_id, location_id, qty, kind, rate, note, created_by)
             VALUES ($1, $2, $3, 'opening', $4, 'Opening stock', $5)`,
            [row!.id, loc, qty, purchase, userId],
          );
        }
      }
    }
  }

  const opening = addDays(todayISO(), -40);
  const parties: [string, string, string, number, number][] = [
    // kind, name, tier, credit limit, opening balance (+ they owe us, - we owe them)
    ["contractor", "Ramesh Plumbing Works", "contractor", 50000, 12500],
    ["contractor", "Sharma Electricals", "contractor", 30000, 4200],
    ["customer", "Anil Verma", "retail", 0, 0],
    ["supplier", "Mehta Pipe Traders", "retail", 0, -18000],
  ];
  for (const [kind, name, tier, limit, bal] of parties) {
    const p = await t.q1<{ id: number }>(
      `INSERT INTO parties (kind, name, price_tier, credit_limit) VALUES ($1, $2, $3, $4) RETURNING id`,
      [kind, name, tier, limit],
    );
    if (bal !== 0) {
      await t.q(
        `INSERT INTO party_ledger (party_id, date, kind, amount, note, created_by)
         VALUES ($1, $2, 'opening', $3, 'Opening balance', $4)`,
        [p!.id, opening, bal, userId],
      );
    }
  }
}
