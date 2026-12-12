import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { lancerImport } from "@/lib/import";
import { maintenant } from "@/lib/time";
import { heure, jour, libellePari, libelleResultat, SPORT, type Bet } from "@/lib/format";

export default function MatchsPage(props: PageProps<"/groupes/[id]/matchs">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Chargement des matchs…</p>}>
      <Matchs params={props.params} />
    </Suspense>
  );
}

type Match = {
  id: string;
  competition_code: string;
  home_team: string;
  away_team: string;
  kickoff_at: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
};

async function Matchs({ params }: { params: PageProps<"/groupes/[id]/matchs">["params"] }) {
  const { id } = await params;
  // Met à jour les matchs et règle les paris si le dernier import date de plus de 20 minutes.
  await lancerImport();

  const { supabase, user } = await getUser();
  if (!user) return null;

  const { data: groupe } = await supabase.from("groups").select("id, name").eq("id", id).maybeSingle();
  if (!groupe) notFound();

  const [{ data: interets }, { data: equipes }] = await Promise.all([
    supabase.from("group_interests").select("competition_code").eq("group_id", id),
    supabase.from("group_teams").select("competition_code, team_name").eq("group_id", id),
  ]);
  // Équipes suivies par championnat ; aucun choix = tout le championnat.
  const suivies = new Map<string, Set<string>>();
  for (const e of equipes ?? []) {
    if (!suivies.has(e.competition_code)) suivies.set(e.competition_code, new Set());
    suivies.get(e.competition_code)!.add(e.team_name);
  }
  const suit = (m: Match) => {
    const t = suivies.get(m.competition_code);
    return !t || t.has(m.home_team) || t.has(m.away_team);
  };
  const codes = (interets ?? []).map((i) => i.competition_code);
  const day = 24 * 3600 * 1000;
  const now = maintenant();

  const [{ data: matchs }, { data: paris }, { data: membre }] = await Promise.all([
    supabase
      .from("matches")
      .select("id, competition_code, home_team, away_team, kickoff_at, status, home_score, away_score")
      .in("competition_code", codes.length ? codes : ["-"])
      .gte("kickoff_at", new Date(now - 3 * day).toISOString())
      .lte("kickoff_at", new Date(now + 7 * day).toISOString())
      .order("kickoff_at"),
    supabase
      .from("bets")
      .select("match_id, kind, pick, home_score, away_score, stake, payout, status")
      .eq("group_id", id)
      .eq("user_id", user.id),
    supabase.from("group_members").select("balance").eq("group_id", id).eq("user_id", user.id).single(),
  ]);

  const mesParis = new Map((paris ?? []).map((p) => [p.match_id, p as Bet & { match_id: string }]));
  const visibles = (matchs ?? []).filter((m) => suit(m) || mesParis.has(m.id));
  const aVenir = visibles.filter((m) => new Date(m.kickoff_at).getTime() > now && m.status === "a_venir");
  const passes = visibles.filter((m) => !aVenir.includes(m)).reverse();

  return (
    <>
      <Link href={`/groupes/${id}`} className="text-sm text-stone-500">← {groupe.name}</Link>
      <header>
        <h1 className="text-2xl font-bold">Matchs de la semaine</h1>
        <p className="text-stone-600">Ton solde : <strong>{membre?.balance ?? 0} brouzoufs</strong></p>
      </header>

      {aVenir.length === 0 && passes.length === 0 && (
        <p className="text-stone-600">Aucun match pour l&apos;instant. Reviens un peu plus tard.</p>
      )}

      {groupParJour(aVenir).map(([d, ms]) => (
        <section key={d} className="flex flex-col gap-2">
          <h2 className="font-semibold capitalize">{d}</h2>
          <ul className="flex flex-col gap-2">
            {ms.map((m) => (
              <LigneMatch key={m.id} m={m} pari={mesParis.get(m.id)} groupId={id} now={now} />
            ))}
          </ul>
        </section>
      ))}

      {passes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">En cours et terminés</h2>
          <ul className="flex flex-col gap-2">
            {passes.map((m) => (
              <LigneMatch key={m.id} m={m} pari={mesParis.get(m.id)} groupId={id} now={now} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function groupParJour(ms: Match[]) {
  const out = new Map<string, Match[]>();
  for (const m of ms) {
    const d = jour(m.kickoff_at);
    out.set(d, [...(out.get(d) ?? []), m]);
  }
  return [...out.entries()];
}

const STATUT: Record<string, string> = {
  en_cours: "En cours",
  reporte: "Reporté",
  annule: "Annulé",
};

function LigneMatch({ m, pari, groupId, now }: { m: Match; pari?: Bet; groupId: string; now: number }) {
  const score = m.home_score !== null && m.away_score !== null ? `${m.home_score} - ${m.away_score}` : heure(m.kickoff_at);
  return (
    <li>
      <Link href={`/groupes/${groupId}/matchs/${m.id}`} className="flex flex-col gap-1 rounded-xl bg-white p-3 shadow-sm">
        <div className="flex items-center justify-between text-xs text-stone-500">
          <span>{SPORT[m.competition_code] ?? m.competition_code}</span>
          <span>{STATUT[m.status] ?? ""}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex-1 text-right font-medium">{m.home_team}</span>
          <span className="w-16 text-center text-sm tabular-nums text-stone-700">{score}</span>
          <span className="flex-1 font-medium">{m.away_team}</span>
        </div>
        <div className="text-center text-sm">
          {pari ? (
            <span className={pari.status === "gagne" ? "text-green-700" : pari.status === "perdu" ? "text-red-600" : "text-stone-600"}>
              {libellePari(pari, m.home_team, m.away_team)} · {libelleResultat(pari)}
            </span>
          ) : m.status === "a_venir" && new Date(m.kickoff_at).getTime() > now ? (
            <span className="font-semibold text-green-700">Parier →</span>
          ) : (
            <span className="text-stone-400">Pas de pari</span>
          )}
        </div>
      </Link>
    </li>
  );
}
