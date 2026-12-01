"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { PickerVariant } from "@/lib/data";
import { inr, qty } from "@/lib/format";

export type ItemSearchHandle = { focus: () => void };

const norm = (s: string) => s.toLowerCase().replace(/["”″]/g, "").replace(/\s+/g, " ");

export function variantName(v: { item_name: string; variant_name: string }) {
  return v.variant_name ? `${v.item_name} ${v.variant_name}` : v.item_name;
}

type Props = {
  variants: PickerVariant[];
  onPick: (v: PickerVariant) => void;
  priceOf: (v: PickerVariant) => number;
  stockAt?: string; // location id to show stock for
  placeholder?: string;
};

/**
 * Keyboard-first item finder: type any part of name, size, brand or barcode.
 * Enter adds the highlighted match; a barcode scanner's exact SKU + Enter adds instantly.
 */
export const ItemSearch = forwardRef<ItemSearchHandle, Props>(function ItemSearch(
  { variants, onPick, priceOf, stockAt, placeholder },
  ref,
) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }));

  const index = useMemo(
    () =>
      variants.map((v) => ({
        v,
        name: norm(`${v.item_name} ${v.variant_name} ${v.sku ?? ""}`),
        hay: norm(`${v.item_name} ${v.variant_name} ${v.sku ?? ""} ${v.brand ?? ""} ${v.category ?? ""}`),
      })),
    [variants],
  );

  const matches = useMemo(() => {
    const t = norm(text).trim();
    if (!t) return [];
    const tokens = t.split(" ");
    // Rank: more words found in the item's own name first, then the shop's best sellers.
    const nameHits = (x: { name: string }) => tokens.filter((tok) => x.name.includes(tok)).length;
    return index
      .filter((x) => tokens.every((tok) => x.hay.includes(tok)))
      .sort((a, b) => nameHits(b) - nameHits(a) || (b.v.sold ?? 0) - (a.v.sold ?? 0))
      .slice(0, 12)
      .map((x) => x.v);
  }, [text, index]);

  const pick = (v: PickerVariant) => {
    onPick(v);
    setText("");
    setActive(0);
    setOpen(false);
    input.current?.focus();
  };

  return (
    <div className="relative">
      <input
        ref={input}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const exact = variants.find((v) => v.sku && v.sku.toLowerCase() === text.trim().toLowerCase());
            const chosen = exact ?? matches[active];
            if (chosen) pick(chosen);
          } else if (e.key === "Escape") {
            setText("");
          }
        }}
        className="input py-2.5 text-base"
        placeholder={placeholder ?? 'Type item or size, e.g. "gi 3/4", "wire red", or scan barcode'}
        autoComplete="off"
      />
      {open && matches.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {matches.map((v, i) => {
            const stock = stockAt ? Number(v.stock?.[stockAt] ?? 0) : Number(v.total);
            return (
              <li
                key={v.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(v);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${
                  i === active ? "bg-brand-50" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{variantName(v)}</div>
                  <div className="truncate text-xs text-slate-500">
                    {[v.brand, v.category, v.sku && `#${v.sku}`, v.rack && `Rack ${v.rack}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="tabular-nums">{inr(priceOf(v))}/{v.unit}</div>
                  <div className={`text-xs tabular-nums ${stock <= 0 ? "text-red-600" : "text-slate-500"}`}>
                    Stock {qty(stock)} {v.unit}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
