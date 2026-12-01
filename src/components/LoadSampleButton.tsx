"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadSampleData } from "@/app/actions/items";

export function LoadSampleButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div>
      <button
        className="btn btn-primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await loadSampleData();
            if (!r.ok) setError(r.error);
            else router.refresh();
          })
        }
      >
        {pending ? "Loading..." : "Load sample data"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
