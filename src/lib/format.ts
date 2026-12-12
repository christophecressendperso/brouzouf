const TZ = "Europe/Paris";

export function jour(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(
    new Date(iso),
  );
}

export function heure(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));
}

export type Bet = {
  kind: string;
  pick: string | null;
  home_score: number | null;
  away_score: number | null;
  stake: number;
  payout: number | null;
  status: string;
};

export function libellePari(b: Bet, home: string, away: string) {
  if (b.kind === "score") return `Score ${b.home_score}-${b.away_score}`;
  if (b.pick === "1") return `${home} gagne`;
  if (b.pick === "2") return `${away} gagne`;
  return "Match nul";
}

export function libelleResultat(b: Bet) {
  if (b.status === "gagne") return `Gagné : +${b.payout}`;
  if (b.status === "perdu") return `Perdu : -${b.stake}`;
  if (b.status === "rembourse") return `Remboursé : ${b.payout}`;
  return `Mise : ${b.stake}`;
}

export const SPORT: Record<string, string> = { FL1: "Ligue 1", TOP14: "Top 14" };
