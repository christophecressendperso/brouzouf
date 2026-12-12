import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { maintenant } from "@/lib/time";
import { heure, jour, libellePari, libelleResultat, SPORT, type Bet } from "@/lib/format";
import { FormulairePari } from "@/components/formulaire-pari";

export default function MatchPage(props: PageProps<"/groupes/[id]/matchs/[matchId]">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Chargement…</p>}>
      <MatchDetail params={props.params} />
    </Suspense>
  );
}

async function MatchDetail({ params }: { params: PageProps<"/groupes/[id]/matchs/[matchId]">["params"] }) {
  const { id, matchId } = await params;
  const { supabase, user } = await getUser();
  if (!user) return null;

  const [{ data: m }, { data: membre }, { data: paris }] = await Promise.all([
    supabase
      .from("matches")
      .select("id, competition_code, home_team, away_team, kickoff_at, status, home_score, away_score")
      .eq("id", matchId)
      .maybeSingle(),
    supabase.from("group_members").select("balance").eq("group_id", id).eq("user_id", user.id).maybeSingle(),
    supabase
      .from("bets")
      .select("user_id, kind, pick, home_score, away_score, stake, payout, status, profiles(display_name)")
      .eq("group_id", id)
      .eq("match_id", matchId)
      .order("stake", { ascending: false }),
  ]);
  if (!m || !membre) notFound();

  const monPari = paris?.find((p) => p.user_id === user.id) as Bet | undefined;
  const ouvert = m.status === "a_venir" && new Date(m.kickoff_at).getTime() > maintenant();
  const termine = m.home_score !== null && m.away_score !== null;

  return (
    <>
      <Link href={`/groupes/${id}/matchs`} className="text-sm text-stone-500">← Matchs de la semaine</Link>

      <header className="rounded-xl bg-white p-4 text-center shadow-sm">
        <p className="text-xs text-stone-500">
          {SPORT[m.competition_code]} · <span className="capitalize">{jour(m.kickoff_at)}</span> à {heure(m.kickoff_at)}
        </p>
        <div className="mt-3 flex items-center gap-2">
          <span className="flex-1 text-right text-lg font-semibold">{m.home_team}</span>
          <span className="w-20 text-xl tabular-nums">{termine ? `${m.home_score} - ${m.away_score}` : "vs"}</span>
          <span className="flex-1 text-left text-lg font-semibold">{m.away_team}</span>
        </div>
      </header>

      {monPari ? (
        <section className="rounded-xl bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Ton pari</h2>
          <p className="mt-1">{libellePari(monPari, m.home_team, m.away_team)}</p>
          <p className="text-sm text-stone-600">{libelleResultat(monPari)}</p>
        </section>
      ) : ouvert ? (
        <FormulairePari
          groupId={id}
          matchId={m.id}
          home={m.home_team}
          away={m.away_team}
          balance={membre.balance}
          rugby={m.competition_code === "TOP14"}
        />
      ) : (
        <p className="text-stone-600">Les paris sont fermés pour ce match.</p>
      )}

      {!ouvert && paris && paris.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Les paris du groupe</h2>
          <ul className="flex flex-col divide-y rounded-xl bg-white text-sm shadow-sm">
            {paris.map((p) => (
              <li key={p.user_id} className="flex items-center justify-between gap-2 p-3">
                <span className="font-medium">{(p.profiles as unknown as { display_name: string }).display_name}</span>
                <span className="flex-1 text-stone-600">{libellePari(p as Bet, m.home_team, m.away_team)}</span>
                <span>{libelleResultat(p as Bet)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ouvert && (
        <p className="text-sm text-stone-500">
          Les paris des autres membres seront visibles au coup d&apos;envoi.
        </p>
      )}
    </>
  );
}
