import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Lien d'invitation : /rejoindre/<code>. Le proxy envoie d'abord vers la connexion si besoin.
export async function GET(request: NextRequest, ctx: RouteContext<"/rejoindre/[code]">) {
  const { code } = await ctx.params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rejoindre_groupe", { p_code: code });
  const origin = request.nextUrl.origin;
  if (error || !data) return NextResponse.redirect(`${origin}/?erreur=invitation`);
  return NextResponse.redirect(`${origin}/groupes/${data}`);
}
