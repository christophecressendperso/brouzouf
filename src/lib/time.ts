/** Heure courante côté serveur (composants serveur rendus à chaque requête). */
export function maintenant(): number {
  return Date.now();
}
