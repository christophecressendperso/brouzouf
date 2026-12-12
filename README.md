# Brouzouf

Paris sportifs entre amis, en brouzoufs (monnaie virtuelle, sans argent réel).
Site web installable sur le téléphone (PWA), Next.js + Supabase.

Les règles du jeu sont décrites dans le document de cadrage du projet.

## État

- Étape 2 : comptes par lien magique, groupes, invitations par lien,
  portefeuille de 1 000 brouzoufs par groupe, classement, historique, recharge du lundi.
- Étape 3 : matchs de la semaine (Ligue 1, Top 14), dépôt des paris, règlement automatique.
- Étape 4 : statistiques anonymes entre groupes.

## Installation

1. Créer un projet gratuit sur [supabase.com](https://supabase.com).
2. Dans Supabase, ouvrir **SQL Editor** et exécuter
   les fichiers de `supabase/migrations/`, dans l'ordre (0001, 0002, …).
3. Dans **Authentication > URL Configuration**, ajouter
   `http://localhost:3000/**` et `https://<ton-app>.vercel.app/**` aux URL de redirection,
   et mettre l'adresse Vercel comme Site URL.
4. Copier `.env.example` en `.env.local` et y mettre l'URL et la clé `anon`
   (Supabase > Project Settings > API).
5. `npm install` puis `npm run dev`, et ouvrir http://localhost:3000.

## Import des matchs et règlement

`src/lib/import.ts` récupère les matchs (football-data.org pour la Ligue 1, API-Rugby
pour le Top 14) des 3 derniers jours et des 7 prochains, puis règle les paris des matchs
terminés (`regler_matchs()` en SQL). Il tourne :

- à l'ouverture de la page des matchs, au plus une fois toutes les 20 minutes ;
- chaque jour à 5 h UTC via Vercel Cron (`vercel.json` → `/api/cron`).

Variables à définir sur Vercel : `SUPABASE_SECRET_KEY`, `FOOTBALL_DATA_TOKEN`,
`API_SPORTS_KEY`, `CRON_SECRET` (voir `.env.example`).

## Recharge du lundi

Dans Supabase, activer l'extension `pg_cron`, puis :

```sql
select cron.schedule('recharge-lundi', '0 6 * * 1', 'select public.recharge_hebdomadaire()');
```

## Sécurité

L'appli n'écrit jamais directement dans les tables : toutes les actions passent par
des fonctions SQL qui vérifient les droits (membre, administrateur). Les règles
d'accès (RLS) limitent la lecture aux groupes dont on est membre.

## Tests de la base

Avec un PostgreSQL local :

```sh
createdb brouzouf_test
psql -d brouzouf_test -f supabase/tests/supabase_stub.sql -f supabase/migrations/0001_groupes_portefeuilles.sql -f supabase/migrations/0002_corrige_code_invitation.sql
psql -d brouzouf_test -f supabase/migrations/0003_matchs_paris.sql
psql -d brouzouf_test -f supabase/tests/test_groupes.sql   # ou test_paris.sql, sur une base neuve
```

Les erreurs « permission denied » et « Réservé à l'administrateur » sont attendues :
elles prouvent que les tentatives de triche sont bloquées. Aucune ligne ne doit afficher `f`.
