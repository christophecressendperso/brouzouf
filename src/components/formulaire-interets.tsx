"use client";

import { useActionState, useState } from "react";
import { definirInterets } from "@/app/actions";

type Compet = { code: string; name: string; teams: string[] };

export function FormulaireInterets({
  groupId,
  competitions,
  suivies,
  equipes,
}: {
  groupId: string;
  competitions: Compet[];
  suivies: string[];
  equipes: string[];
}) {
  const [state, action, pending] = useActionState(definirInterets.bind(null, groupId), undefined);
  const [actives, setActives] = useState(new Set(suivies));

  return (
    <form action={action} className="flex flex-col gap-4">
      {competitions.map((c) => (
        <fieldset key={c.code} className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm">
          <label className="flex items-center gap-2 text-lg font-semibold">
            <input
              type="checkbox"
              name="competitions"
              value={c.code}
              checked={actives.has(c.code)}
              onChange={(e) => {
                const next = new Set(actives);
                if (e.target.checked) next.add(c.code);
                else next.delete(c.code);
                setActives(next);
              }}
            />
            {c.name}
          </label>
          {actives.has(c.code) &&
            (c.teams.length === 0 ? (
              <p className="text-sm text-stone-500">
                La liste des équipes apparaîtra dès que les premiers matchs auront été récupérés.
              </p>
            ) : (
              <>
                <p className="text-sm text-stone-600">
                  Coche des équipes pour ne voir que leurs matchs. Rien de coché = tous les matchs du championnat.
                </p>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {c.teams.map((t) => (
                    <label key={t} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="teams"
                        value={`${c.code}|${t}`}
                        defaultChecked={equipes.includes(`${c.code}|${t}`)}
                      />
                      {t}
                    </label>
                  ))}
                </div>
              </>
            ))}
        </fieldset>
      ))}
      <button disabled={pending} className="rounded-xl bg-green-700 px-4 py-3 font-semibold text-white disabled:opacity-50">
        {pending ? "Enregistrement…" : "Enregistrer"}
      </button>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
