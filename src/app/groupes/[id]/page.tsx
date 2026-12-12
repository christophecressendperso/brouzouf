import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getUser } from "@/lib/supabase/server";
import { regenererInvitation, renommerGroupe, retirerMembre, quitterGroupe } from "@/app/actions";
import { CopierLien } from "@/components/copier-lien";

export default function GroupePage(props: PageProps<"/groupes/[id]">) {
  return (
    <>
      <Link href="/" className="text-sm text-stone-500">← Mes groupes</Link>
      <Suspense fallback={<p className="text-stone-500">Chargement…</p>}>
        <Groupe params={props.params} />
      </Suspense>
    </>
  );
}

async function Groupe({ params }: { params: PageProps<"/groupes/[id]">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await getUser();
  if (!user) return null;

  const { data: groupe } = await supabase.from("groups").select("id, name").eq("id", id).maybeSingle();
  if (!groupe) notFound();

  const [{ data: membres }, { data: code }, { data: interets }, { data: equipes }, { data: historique }] = await Promise.all([
    supabase
      .from("group_members")
      .select("user_id, role, balance, profiles(display_name)")
      .eq("group_id", id)
      .order("balance", { ascending: false }),
    supabase.rpc("code_invitation", { p_group: id }),
    supabase.from("group_interests").select("competitions(name)").eq("group_id", id),
    supabase.from("group_teams").select("team_name").eq("group_id", id),
    supabase
      .from("wallet_transactions")
      .select("id, amount, kind, created_at")
      .eq("group_id", id)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const moi = membres?.find((m) => m.user_id === user.id);
  const admin = moi?.role === "admin";
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? `${proto}://${host}`;
  const lien = `${site}/rejoindre/${code}`;

  return (
    <>
      <header>
        <h1 className="text-2xl font-bold">{groupe.name}</h1>
        <p className="text-sm text-stone-600">
          {interets?.map((i) => (i.competitions as unknown as { name: string }).name).join(" · ")}
          {equipes && equipes.length > 0 && ` · ${equipes.map((e) => e.team_name).join(", ")}`}
        </p>
        {admin && (
          <Link href={`/groupes/${id}/interets`} className="text-sm text-green-700 underline">
            Choisir les championnats et les équipes
          </Link>
        )}
        <p className="mt-2 text-lg">
          Ton solde : <strong>{moi?.balance ?? 0} brouzoufs</strong>
        </p>
      </header>

      <Link
        href={`/groupes/${id}/matchs`}
        className="rounded-xl bg-green-700 px-4 py-4 text-center text-lg font-semibold text-white"
      >
        Matchs de la semaine et paris
      </Link>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Classement</h2>
        <ol className="flex flex-col divide-y rounded-xl bg-white shadow-sm">
          {membres?.map((m, i) => (
            <li key={m.user_id} className="flex items-center gap-3 p-3">
              <span className="w-6 text-stone-400">{i + 1}</span>
              <span className="flex-1">
                {(m.profiles as unknown as { display_name: string }).display_name}
                {m.role === "admin" && <span className="ml-2 text-xs text-stone-400">admin</span>}
              </span>
              <span className="text-sm font-medium">{m.balance}</span>
              {admin && m.user_id !== user.id && (
                <form action={retirerMembre.bind(null, id, m.user_id)}>
                  <button className="text-xs text-red-600" title="Retirer du groupe">Retirer</button>
                </form>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-2 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Inviter</h2>
        <CopierLien url={lien} groupName={groupe.name} />
        {admin && (
          <form action={regenererInvitation.bind(null, id)}>
            <button className="text-xs text-stone-500 underline">
              Générer un nouveau lien (l&apos;ancien ne marchera plus)
            </button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Mes mouvements</h2>
        <ul className="flex flex-col divide-y rounded-xl bg-white text-sm shadow-sm">
          {historique?.map((t) => (
            <li key={t.id} className="flex justify-between p-3">
              <span>{LIBELLES[t.kind] ?? t.kind}</span>
              <span className={t.amount >= 0 ? "text-green-700" : "text-red-600"}>
                {t.amount >= 0 ? "+" : ""}
                {t.amount}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {admin ? (
        <form action={renommerGroupe.bind(null, id)} className="flex gap-2">
          <input
            name="name"
            defaultValue={groupe.name}
            maxLength={60}
            className="flex-1 rounded-xl border border-stone-300 px-3 py-2"
          />
          <button className="rounded-xl border border-stone-300 px-3 py-2 text-sm">Renommer</button>
        </form>
      ) : (
        <form action={quitterGroupe.bind(null, id)}>
          <button className="text-sm text-red-600 underline">Quitter le groupe</button>
        </form>
      )}
    </>
  );
}

const LIBELLES: Record<string, string> = {
  initial: "Solde de départ",
  mise: "Mise",
  gain: "Gain",
  remboursement: "Remboursement",
  recharge: "Recharge du lundi",
};
