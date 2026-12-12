import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

type Status = "a_venir" | "en_cours" | "termine" | "reporte" | "annule";

type MatchRow = {
  competition_code: string;
  external_id: string;
  home_team: string;
  away_team: string;
  kickoff_at: string;
  status: Status;
  home_score: number | null;
  away_score: number | null;
};

/** Les matchs des 3 derniers jours (pour les résultats) et des 7 prochains. */
function fenetre() {
  const day = 24 * 3600 * 1000;
  const from = new Date(Date.now() - 3 * day);
  const to = new Date(Date.now() + 7 * day);
  return { from, to, iso: (d: Date) => d.toISOString().slice(0, 10) };
}

// ---------------------------------------------------------------------------
// Football : football-data.org (Ligue 1)
// ---------------------------------------------------------------------------
const FOOT_STATUS: Record<string, Status> = {
  SCHEDULED: "a_venir",
  TIMED: "a_venir",
  IN_PLAY: "en_cours",
  PAUSED: "en_cours",
  LIVE: "en_cours",
  FINISHED: "termine",
  AWARDED: "termine",
  POSTPONED: "reporte",
  SUSPENDED: "reporte",
  CANCELLED: "annule",
};

type FootMatch = {
  id: number;
  utcDate: string;
  status: string;
  homeTeam: { name: string; shortName?: string };
  awayTeam: { name: string; shortName?: string };
  score: {
    fullTime: { home: number | null; away: number | null };
    regularTime?: { home: number | null; away: number | null };
  };
};

async function importerFootball(): Promise<MatchRow[]> {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) throw new Error("FOOTBALL_DATA_TOKEN manquant");
  const { from, to, iso } = fenetre();
  const res = await fetch(
    `https://api.football-data.org/v4/competitions/FL1/matches?dateFrom=${iso(from)}&dateTo=${iso(to)}`,
    { headers: { "X-Auth-Token": token }, cache: "no-store" },
  );
  if (!res.ok) throw new Error(`football-data.org : HTTP ${res.status}`);
  const data = (await res.json()) as { matches: FootMatch[] };
  return data.matches.map((m) => {
    // Le résultat retenu est celui du temps réglementaire.
    const score = m.score.regularTime ?? m.score.fullTime;
    return {
      competition_code: "FL1",
      external_id: String(m.id),
      home_team: m.homeTeam.shortName || m.homeTeam.name,
      away_team: m.awayTeam.shortName || m.awayTeam.name,
      kickoff_at: m.utcDate,
      status: FOOT_STATUS[m.status] ?? "a_venir",
      home_score: score.home,
      away_score: score.away,
    };
  });
}

// ---------------------------------------------------------------------------
// Rugby : API-Rugby d'API-Sports (Top 14)
// ---------------------------------------------------------------------------
const RUGBY_STATUS: Record<string, Status> = {
  NS: "a_venir",
  TBD: "a_venir",
  "1H": "en_cours",
  HT: "en_cours",
  "2H": "en_cours",
  ET: "en_cours",
  BT: "en_cours",
  PT: "en_cours",
  FT: "termine",
  AET: "termine",
  AW: "termine",
  POST: "reporte",
  INTR: "reporte",
  CANC: "annule",
  ABD: "annule",
};

type RugbyGame = {
  id: number;
  date: string;
  status: { short: string };
  teams: { home: { name: string }; away: { name: string } };
  scores: { home: number | null; away: number | null };
};

async function apiRugby<T>(path: string): Promise<T> {
  const key = process.env.API_SPORTS_KEY;
  if (!key) throw new Error("API_SPORTS_KEY manquant");
  const res = await fetch(`https://v1.rugby.api-sports.io${path}`, {
    headers: { "x-apisports-key": key },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API-Rugby : HTTP ${res.status}`);
  const data = (await res.json()) as { response: T; errors: unknown };
  const errors = data.errors && Object.keys(data.errors).length ? JSON.stringify(data.errors) : "";
  if (errors) throw new Error(`API-Rugby : ${errors}`);
  return data.response;
}

/** Retrouve l'identifiant du Top 14 chez API-Rugby, une seule fois, puis le garde en base. */
async function idTop14(db: SupabaseClient): Promise<string> {
  const { data } = await db.from("competitions").select("external_ref").eq("code", "TOP14").single();
  if (data?.external_ref) return data.external_ref;
  const leagues = await apiRugby<{ id: number; name: string; country: { name: string } }[]>(
    "/leagues?search=top%2014",
  );
  const top14 = leagues.find((l) => l.country?.name === "France") ?? leagues[0];
  if (!top14) throw new Error("API-Rugby : Top 14 introuvable");
  await db.from("competitions").update({ external_ref: String(top14.id) }).eq("code", "TOP14");
  return String(top14.id);
}

async function importerRugby(db: SupabaseClient): Promise<MatchRow[]> {
  const league = await idTop14(db);
  const now = new Date();
  // La saison 2025-2026 s'appelle « 2025 » : elle commence en été.
  const season = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const games = await apiRugby<RugbyGame[]>(`/games?league=${league}&season=${season}`);
  const { from, to } = fenetre();
  return games
    .filter((g) => {
      const d = new Date(g.date);
      return d >= from && d <= to;
    })
    .map((g) => ({
      competition_code: "TOP14",
      external_id: String(g.id),
      home_team: g.teams.home.name,
      away_team: g.teams.away.name,
      kickoff_at: new Date(g.date).toISOString(),
      status: RUGBY_STATUS[g.status.short] ?? "a_venir",
      home_score: g.scores.home,
      away_score: g.scores.away,
    }));
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------
export type ImportReport = { ran: boolean; imported: number; settled: number; errors: string[] };

/**
 * Importe les matchs et règle ceux qui sont terminés.
 * Sans `force`, ne fait rien si le dernier import date de moins de `minutes`.
 */
export async function lancerImport({ force = false, minutes = 20 } = {}): Promise<ImportReport> {
  const report: ImportReport = { ran: false, imported: 0, settled: 0, errors: [] };
  const db = createAdminClient();
  if (!db) {
    report.errors.push("SUPABASE_SECRET_KEY manquant");
    return report;
  }

  // Réserve le créneau d'import (évite deux imports en parallèle).
  const limit = new Date(Date.now() - (force ? 0 : minutes) * 60_000).toISOString();
  await db.from("import_state").upsert(
    { key: "matchs", last_run: "2000-01-01T00:00:00Z" },
    { onConflict: "key", ignoreDuplicates: true },
  );
  const { data: claimed } = await db
    .from("import_state")
    .update({ last_run: new Date().toISOString() })
    .eq("key", "matchs")
    .lte("last_run", limit)
    .select();
  if (!claimed || claimed.length === 0) return report;
  report.ran = true;

  const sources: [string, () => Promise<MatchRow[]>][] = [
    ["Ligue 1", importerFootball],
    ["Top 14", () => importerRugby(db)],
  ];

  for (const [name, load] of sources) {
    try {
      const rows = await load();
      if (rows.length === 0) continue;
      const payload = rows.map((r) => ({
        ...r,
        updated_at: new Date().toISOString(),
        // Un match reporté puis reprogrammé redevient ouvert aux paris.
        ...(r.status === "a_venir" ? { settled_at: null } : {}),
      }));
      const { error } = await db
        .from("matches")
        .upsert(payload, { onConflict: "competition_code,external_id" });
      if (error) throw new Error(error.message);
      report.imported += rows.length;
    } catch (e) {
      report.errors.push(`${name} : ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const { data: settled, error } = await db.rpc("regler_matchs");
  if (error) report.errors.push(`Règlement : ${error.message}`);
  else report.settled = settled ?? 0;

  return report;
}
