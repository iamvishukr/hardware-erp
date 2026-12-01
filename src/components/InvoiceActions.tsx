"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelInvoice } from "@/app/actions/billing";

export function InvoiceActions({
  id,
  whatsapp,
  canCancel,
  thermalHref,
  a4Href,
  isThermal,
}: {
  id: number;
  whatsapp: string;
  canCancel: boolean;
  thermalHref: string;
  a4Href: string;
  isThermal: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
      <button className="btn btn-primary" onClick={() => window.print()}>Print</button>
      <a className="btn" href={whatsapp} target="_blank" rel="noreferrer">Send on WhatsApp</a>
      <Link className="btn" href={isThermal ? a4Href : thermalHref}>{isThermal ? "A4 format" : "Thermal 80mm"}</Link>
      <Link className="btn" href="/billing">New bill</Link>
      {canCancel && (
        <button
          className="btn btn-danger"
          disabled={pending}
          onClick={() => {
            if (!window.confirm("Cancel this bill? Stock will come back and udhaar will be reversed.")) return;
            start(async () => {
              const r = await cancelInvoice(id);
              if (!r.ok) setError(r.error);
              else router.refresh();
            });
          }}
        >
          {pending ? "Cancelling..." : "Cancel bill"}
        </button>
      )}
      {error && <span className="text-sm text-red-600">{error}</span>}
    </div>
  );
}
