"use client";

import { useTransition } from "react";
import { setUserActive } from "@/app/actions/manage";

export function UserToggle({ id, active }: { id: number; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      className="btn btn-sm"
      disabled={pending}
      onClick={() => start(() => setUserActive(id, !active))}
    >
      {active ? "Switch off" : "Switch on"}
    </button>
  );
}
