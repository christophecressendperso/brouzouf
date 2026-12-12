-- Sur Supabase, pgcrypto est installé dans le schéma "extensions" : gen_random_bytes
-- n'est donc pas visible depuis le schéma public. On utilise gen_random_uuid(),
-- intégré à PostgreSQL, pour fabriquer le code d'invitation (12 caractères).
create or replace function public.nouveau_code_invitation() returns text
language sql volatile set search_path = public, pg_catalog as $$
  select substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
$$;
