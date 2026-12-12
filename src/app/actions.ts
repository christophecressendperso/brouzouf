"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ActionState = { error?: string } | undefined;

export async function creerGroupe(_: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Donne un nom au groupe." };
  const competitions = formData.getAll("competitions").map(String);
  if (competitions.length === 0) return { error: "Choisis au moins une compétition." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("creer_groupe", {
    p_name: name,
    p_competitions: competitions,
  });
  if (error) return { error: error.message };
  redirect(`/groupes/${data}`);
}

export async function renommerGroupe(groupId: string, formData: FormData) {
  const supabase = await createClient();
  await supabase.rpc("renommer_groupe", {
    p_group: groupId,
    p_name: String(formData.get("name") ?? ""),
  });
  revalidatePath(`/groupes/${groupId}`);
}

export async function regenererInvitation(groupId: string) {
  const supabase = await createClient();
  await supabase.rpc("regenerer_invitation", { p_group: groupId });
  revalidatePath(`/groupes/${groupId}`);
}

export async function retirerMembre(groupId: string, userId: string) {
  const supabase = await createClient();
  await supabase.rpc("retirer_membre", { p_group: groupId, p_user: userId });
  revalidatePath(`/groupes/${groupId}`);
}

export async function quitterGroupe(groupId: string) {
  const supabase = await createClient();
  await supabase.rpc("quitter_groupe", { p_group: groupId });
  redirect("/");
}

export async function changerPseudo(_: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("display_name") ?? "").trim();
  if (!name || name.length > 40) return { error: "Entre 1 et 40 caractères." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("changer_pseudo", { p_name: name });
  if (error) return { error: error.message };
  revalidatePath("/");
}

export async function deconnexion() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function placerPari(
  groupId: string,
  matchId: string,
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const kind = String(formData.get("kind") ?? "");
  const stake = Number(formData.get("stake"));
  const args: Record<string, unknown> = { p_group: groupId, p_match: matchId, p_kind: kind, p_stake: stake };
  if (kind === "vainqueur") {
    const pick = String(formData.get("pick") ?? "");
    if (!["1", "N", "2"].includes(pick)) return { error: "Choisis un résultat." };
    args.p_pick = pick;
  } else if (kind === "score") {
    const home = Number(formData.get("home"));
    const away = Number(formData.get("away"));
    if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) {
      return { error: "Indique un score valide." };
    }
    args.p_home = home;
    args.p_away = away;
  } else {
    return { error: "Choisis un type de pari." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("parier", args);
  if (error) return { error: error.message };
  revalidatePath(`/groupes/${groupId}`, "layout");
}

export async function definirInterets(groupId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const competitions = formData.getAll("competitions").map(String);
  if (competitions.length === 0) return { error: "Choisis au moins un championnat." };
  const teams = formData
    .getAll("teams")
    .map(String)
    .map((v) => {
      const [competition, ...rest] = v.split("|");
      return { competition, team: rest.join("|") };
    });
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_interets", {
    p_group: groupId,
    p_competitions: competitions,
    p_teams: teams,
  });
  if (error) return { error: error.message };
  revalidatePath(`/groupes/${groupId}`, "layout");
  redirect(`/groupes/${groupId}`);
}
