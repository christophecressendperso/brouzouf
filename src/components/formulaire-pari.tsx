"use client";

import { useActionState, useState } from "react";
import { placerPari } from "@/app/actions";

type Props = { groupId: string; matchId: string; home: string; away: string; balance: number; rugby: boolean };

export function FormulairePari({ groupId, matchId, home, away, balance, rugby }: Props) {
  const [state, action, pending] = useActionState(placerPari.bind(null, groupId, matchId), undefined);
  const [kind, setKind] = useState<"vainqueur" | "score">("vainqueur");
  const max = Math.min(500, balance);
  const [stake, setStake] = useState(Math.min(50, max));

  if (max < 10) {
    return <p className="text-stone-600">Solde insuffisant pour parier (minimum 10). La recharge arrive lundi.</p>;
  }

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("Ton pari sera définitif : impossible de le modifier ou de l'annuler. On valide ?")) {
          e.preventDefault();
        }
      }}
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm"
    >
      <h2 className="font-semibold">Ton pari</h2>
      <input type="hidden" name="kind" value={kind} />

      <div className="grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1 text-sm">
        {(["vainqueur", "score"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`rounded-lg py-2 ${kind === k ? "bg-white font-semibold shadow-sm" : "text-stone-600"}`}
          >
            {k === "vainqueur" ? "Vainqueur" : "Score exact"}
          </button>
        ))}
      </div>

      {kind === "vainqueur" ? (
        <div className="grid grid-cols-3 gap-2 text-sm">
          {[
            ["1", home],
            ["N", "Nul"],
            ["2", away],
          ].map(([v, label]) => (
            <label key={v} className="flex cursor-pointer items-center justify-center rounded-xl border border-stone-300 p-3 text-center has-[:checked]:border-green-700 has-[:checked]:bg-green-50 has-[:checked]:font-semibold">
              <input type="radio" name="pick" value={v} required className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      ) : (
        <div className="flex items-center justify-center gap-3">
          <label className="flex flex-col items-center gap-1 text-sm">
            <span className="text-stone-600">{home}</span>
            <input name="home" type="number" min={0} max={rugby ? 150 : 20} required defaultValue={rugby ? 20 : 1} className="w-20 rounded-xl border border-stone-300 p-2 text-center text-lg" />
          </label>
          <span className="pt-5">-</span>
          <label className="flex flex-col items-center gap-1 text-sm">
            <span className="text-stone-600">{away}</span>
            <input name="away" type="number" min={0} max={rugby ? 150 : 20} required defaultValue={rugby ? 15 : 1} className="w-20 rounded-xl border border-stone-300 p-2 text-center text-lg" />
          </label>
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span className="flex justify-between text-stone-600">
          <span>Mise</span>
          <span className="font-semibold text-stone-900">{stake} brouzoufs</span>
        </span>
        <input
          name="stake"
          type="range"
          min={10}
          max={max}
          step={10}
          value={stake}
          onChange={(e) => setStake(Number(e.target.value))}
        />
        <span className="flex justify-between text-xs text-stone-400">
          <span>10</span>
          <span>{max}</span>
        </span>
      </label>

      <button disabled={pending} className="rounded-xl bg-green-700 px-4 py-3 font-semibold text-white disabled:opacity-50">
        {pending ? "Enregistrement…" : "Valider mon pari"}
      </button>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <p className="text-xs text-stone-500">
        Les mises du groupe forment une cagnotte, partagée entre les gagnants au prorata de leur mise.
      </p>
    </form>
  );
}
