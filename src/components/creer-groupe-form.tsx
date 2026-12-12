"use client";

import { useActionState } from "react";
import { creerGroupe } from "@/app/actions";

export function CreerGroupeForm({ competitions }: { competitions: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState(creerGroupe, undefined);
  return (
    <form action={action} className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold">Créer un groupe</h2>
      <input
        name="name"
        required
        maxLength={60}
        placeholder="Nom du groupe, ex. Les potes du foot"
        className="rounded-xl border border-stone-300 px-4 py-3"
      />
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 text-sm text-stone-600">Compétitions suivies</legend>
        {competitions.map((c) => (
          <label key={c.code} className="flex items-center gap-2">
            <input type="checkbox" name="competitions" value={c.code} defaultChecked />
            {c.name}
          </label>
        ))}
      </fieldset>
      <button
        disabled={pending}
        className="rounded-xl bg-green-700 px-4 py-3 font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Création…" : "Créer le groupe"}
      </button>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
