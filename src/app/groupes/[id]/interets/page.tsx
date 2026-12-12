import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { FormulaireInterets } from "@/components/formulaire-interets";

export default function InteretsPage(props: PageProps<"/groupes/[id]/interets">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Chargement…</p>}>
      <Interets params={props.params} />
    </Suspense>
  );
}

async function Interets({ params }: { params: PageProps<"/groupes/[id]/interets">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await getUser();
  if (!user) return null;

  const [{ data: groupe }, { data: moi }, { data: competitions }, { data: interets }, { data: equipes }, { data: matchs }] =
    await Promise.all([
      supabase.from("groups").select("id, name").eq("id", id).maybeSingle(),
      supabase.from("group_members").select("role").eq("group_id", id).eq("user_id", user.id).maybeSingle(),
      supabase.from("competitions").select("code, name").order("name"),
      supabase.from("group_interests").select("competition_code").eq("group_id", id),
      supabase.from("group_teams").select("competition_code, team_name").eq("group_id", id),
      supabase.from("matches").select("competition_code, home_team, away_team"),
    ]);
  if (!groupe || !moi) notFound();

  // Les équipes connues = celles des matchs déjà importés, plus celles déjà suivies.
  const parCompet: Record<string, Set<string>> = {};
  for (const m of matchs ?? []) {
    (parCompet[m.competition_code] ??= new Set()).add(m.home_team).add(m.away_team);
  }
  for (const e of equipes ?? []) (parCompet[e.competition_code] ??= new Set()).add(e.team_name);

  return (
    <>
      <Link href={`/groupes/${id}`} className="text-sm text-stone-500">← {groupe.name}</Link>
      <h1 className="text-2xl font-bold">Championnats et équipes suivis</h1>
      {moi.role !== "admin" ? (
        <p className="text-stone-600">Seul l&apos;administrateur du groupe peut modifier ces choix.</p>
      ) : (
        <FormulaireInterets
          groupId={id}
          competitions={(competitions ?? []).map((c) => ({
            code: c.code,
            name: c.name,
            teams: [...(parCompet[c.code] ?? [])].sort((a, b) => a.localeCompare(b, "fr")),
          }))}
          suivies={(interets ?? []).map((i) => i.competition_code)}
          equipes={(equipes ?? []).map((e) => `${e.competition_code}|${e.team_name}`)}
        />
      )}
    </>
  );
}
