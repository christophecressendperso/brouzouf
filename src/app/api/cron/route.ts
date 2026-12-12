import { NextResponse, type NextRequest } from "next/server";
import { lancerImport } from "@/lib/import";

// Appelée chaque jour par Vercel Cron (voir vercel.json) avec l'en-tête
// Authorization: Bearer <CRON_SECRET>. Pour un lancement manuel depuis le
// navigateur : /api/cron?secret=<CRON_SECRET>
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const fourni =
    request.headers.get("authorization")?.replace(/^Bearer /, "") ?? request.nextUrl.searchParams.get("secret");
  if (!secret || fourni !== secret) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const report = await lancerImport({ force: true });
  return NextResponse.json(report);
}
