"use client";

import { useActionState, useEffect, useRef, startTransition } from "react";
import type { FormState } from "@/app/actions/auth";

type Props = {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  children: React.ReactNode;
  submitLabel: string;
  className?: string;
  submitClassName?: string;
  resetOnOk?: boolean;
  confirm?: string;
};

/**
 * Form wired to a server action. Keeps what the user typed when the action returns an error,
 * shows the error or success message, and disables the button while saving.
 */
export function StateForm({ action, children, submitLabel, className, submitClassName, resetOnOk, confirm }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnOk) ref.current?.reset();
  }, [state, resetOnOk]);

  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={submitClassName ?? "btn btn-primary"} disabled={pending}>
          {pending ? "Saving..." : submitLabel}
        </button>
        {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      </div>
    </form>
  );
}
