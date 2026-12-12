import { NextResponse, type NextRequest } from "next/server";
import { lancerImport } from "@/lib/import";

// Appelée chaque jour par Vercel Cron (voir vercel.json), et utilisable à la main
// avec l'en-tête Authorization: Bearer <CRON_SECRET>.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const report = await lancerImport({ force: true });
  return NextResponse.json(report);
}
