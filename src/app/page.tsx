import { Suspense } from "react";
import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { deconnexion } from "./actions";
import { CreerGroupeForm } from "@/components/creer-groupe-form";
import { PseudoForm } from "@/components/pseudo-form";

export default function Accueil(props: PageProps<"/">) {
  return (
    <>
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Brouzouf</h1>
        <form action={deconnexion}>
          <button className="text-sm text-stone-500 underline">Se déconnecter</button>
        </form>
      </header>
      <Suspense fallback={<p className="text-stone-500">Chargement…</p>}>
        <MesGroupes searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function MesGroupes({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { erreur } = await searchParams;
  const { supabase, user } = await getUser();
  if (!user) return null;

  const [{ data: profil }, { data: membres }, { data: competitions }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).single(),
    supabase
      .from("group_members")
      .select("balance, role, groups(id, name)")
      .eq("user_id", user.id)
      .order("joined_at"),
    supabase.from("competitions").select("code, name").order("name"),
  ]);

  return (
    <>
      {erreur === "invitation" && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          Ce lien d&apos;invitation n&apos;est plus valable. Demande-en un nouveau.
        </p>
      )}
      <PseudoForm initial={profil?.display_name ?? ""} />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Mes groupes</h2>
        {membres && membres.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {membres.map((m) => {
              const g = m.groups as unknown as { id: string; name: string };
              return (
                <li key={g.id}>
                  <Link
                    href={`/groupes/${g.id}`}
                    className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm"
                  >
                    <span className="font-medium">{g.name}</span>
                    <span className="text-sm text-stone-600">{m.balance} brouzoufs</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-stone-600">
            Tu n&apos;es dans aucun groupe. Crée le tien ou ouvre un lien d&apos;invitation reçu d&apos;un ami.
          </p>
        )}
      </section>

      <CreerGroupeForm competitions={competitions ?? []} />
    </>
  );
}
