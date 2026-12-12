"use client";

import { useActionState } from "react";
import { changerPseudo } from "@/app/actions";

export function PseudoForm({ initial }: { initial: string }) {
  const [state, action, pending] = useActionState(changerPseudo, undefined);
  return (
    <form action={action} className="flex items-end gap-2">
      <label className="flex flex-1 flex-col gap-1 text-sm">
        <span className="text-stone-600">Ton pseudo</span>
        <input
          name="display_name"
          defaultValue={initial}
          maxLength={40}
          className="rounded-xl border border-stone-300 px-3 py-2"
        />
      </label>
      <button disabled={pending} className="rounded-xl border border-stone-300 px-3 py-2 text-sm">
        OK
      </button>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
