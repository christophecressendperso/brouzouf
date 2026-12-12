-- Étape 2 : profils, groupes, invitations, portefeuilles en brouzoufs.
-- Toutes les écritures sensibles passent par des fonctions SECURITY DEFINER :
-- l'appli n'a aucun droit d'écriture direct sur les tables.

create extension if not exists pgcrypto;

-- Constantes du jeu
create or replace function public.solde_initial() returns integer
language sql immutable as $$ select 1000 $$;

-- ---------------------------------------------------------------------------
-- Profils
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''),
                  split_part(new.email, '@', 1), 'Joueur'), 40)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Compétitions (centres d'intérêt)
-- ---------------------------------------------------------------------------
create table public.competitions (
  code text primary key,
  name text not null,
  sport text not null check (sport in ('football', 'rugby'))
);

insert into public.competitions (code, name, sport) values
  ('FL1', 'Ligue 1', 'football'),
  ('TOP14', 'Top 14', 'rugby');

-- ---------------------------------------------------------------------------
-- Groupes et membres
-- ---------------------------------------------------------------------------
create or replace function public.nouveau_code_invitation() returns text
language sql volatile as $$
  select translate(encode(gen_random_bytes(9), 'base64'), '+/', 'ab')
$$;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  owner_id uuid not null references public.profiles (id),
  invite_code text not null unique default public.nouveau_code_invitation(),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  balance integer not null default public.solde_initial() check (balance >= 0),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

create table public.group_interests (
  group_id uuid not null references public.groups (id) on delete cascade,
  competition_code text not null references public.competitions (code),
  primary key (group_id, competition_code)
);

-- Historique de tous les mouvements de brouzoufs (jamais modifié ni supprimé)
create table public.wallet_transactions (
  id bigint generated always as identity primary key,
  group_id uuid not null,
  user_id uuid not null,
  amount integer not null,
  kind text not null check (kind in ('initial', 'mise', 'gain', 'remboursement', 'recharge')),
  reference uuid,
  created_at timestamptz not null default now(),
  foreign key (group_id, user_id) references public.group_members (group_id, user_id) on delete cascade
);

create index wallet_transactions_member_idx
  on public.wallet_transactions (group_id, user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Aides pour les règles d'accès (SECURITY DEFINER évite la récursion RLS)
-- ---------------------------------------------------------------------------
create or replace function public.est_membre(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = auth.uid()
  )
$$;

create or replace function public.est_admin(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = auth.uid() and role = 'admin'
  )
$$;

create or replace function public.partage_un_groupe(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = p_user
  )
$$;

-- ---------------------------------------------------------------------------
-- Règles d'accès (lecture seule pour l'appli)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.competitions enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_interests enable row level security;
alter table public.wallet_transactions enable row level security;

create policy "profil visible par soi et ses coéquipiers" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.partage_un_groupe(id));

create policy "compétitions visibles" on public.competitions
  for select to authenticated using (true);

create policy "groupe visible par ses membres" on public.groups
  for select to authenticated using (public.est_membre(id));

create policy "membres visibles par les membres" on public.group_members
  for select to authenticated using (public.est_membre(group_id));

create policy "centres d'intérêt visibles par les membres" on public.group_interests
  for select to authenticated using (public.est_membre(group_id));

create policy "historique visible par son propriétaire" on public.wallet_transactions
  for select to authenticated using (user_id = auth.uid());

revoke insert, update, delete on all tables in schema public from anon, authenticated;
revoke all on public.groups from anon;
revoke all on public.group_members from anon;
revoke all on public.wallet_transactions from anon;
-- Le code d'invitation n'est lisible que via la fonction dédiée (admin ou membre).
revoke select on public.groups from authenticated;
grant select (id, name, owner_id, created_at) on public.groups to authenticated;

-- ---------------------------------------------------------------------------
-- Actions
-- ---------------------------------------------------------------------------
create or replace function public.changer_pseudo(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  update public.profiles set display_name = trim(p_name) where id = auth.uid();
end $$;

create or replace function public.creer_groupe(p_name text, p_competitions text[] default array['FL1', 'TOP14'])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_group uuid;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;

  insert into public.groups (name, owner_id)
  values (trim(p_name), auth.uid())
  returning id into v_group;

  insert into public.group_members (group_id, user_id, role)
  values (v_group, auth.uid(), 'admin');

  insert into public.wallet_transactions (group_id, user_id, amount, kind)
  values (v_group, auth.uid(), public.solde_initial(), 'initial');

  insert into public.group_interests (group_id, competition_code)
  select v_group, c from unnest(p_competitions) as c
  on conflict do nothing;

  return v_group;
end $$;

create or replace function public.rejoindre_groupe(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_group uuid;
  v_inserted integer;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;

  select id into v_group from public.groups where invite_code = p_code;
  if v_group is null then raise exception 'Lien d''invitation invalide ou expiré'; end if;

  insert into public.group_members (group_id, user_id)
  values (v_group, auth.uid())
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    insert into public.wallet_transactions (group_id, user_id, amount, kind)
    values (v_group, auth.uid(), public.solde_initial(), 'initial');
  end if;

  return v_group;
end $$;

create or replace function public.code_invitation(p_group uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_membre(p_group) then raise exception 'Accès refusé'; end if;
  return (select invite_code from public.groups where id = p_group);
end $$;

create or replace function public.regenerer_invitation(p_group uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if not public.est_admin(p_group) then raise exception 'Réservé à l''administrateur'; end if;
  update public.groups set invite_code = public.nouveau_code_invitation()
  where id = p_group returning invite_code into v_code;
  return v_code;
end $$;

create or replace function public.renommer_groupe(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_admin(p_group) then raise exception 'Réservé à l''administrateur'; end if;
  update public.groups set name = trim(p_name) where id = p_group;
end $$;

create or replace function public.retirer_membre(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_admin(p_group) then raise exception 'Réservé à l''administrateur'; end if;
  if p_user = auth.uid() then raise exception 'L''administrateur ne peut pas se retirer lui-même'; end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
end $$;

create or replace function public.quitter_groupe(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.est_admin(p_group) then
    raise exception 'L''administrateur ne peut pas quitter son groupe';
  end if;
  delete from public.group_members where group_id = p_group and user_id = auth.uid();
end $$;

-- Recharge du lundi : +100 pour chaque membre sous 100 brouzoufs.
-- Appelée par une tâche planifiée (pg_cron), jamais par l'appli.
create or replace function public.recharge_hebdomadaire() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  with cibles as (
    update public.group_members set balance = balance + 100
    where balance < 100
    returning group_id, user_id
  )
  insert into public.wallet_transactions (group_id, user_id, amount, kind)
  select group_id, user_id, 100, 'recharge' from cibles;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Par défaut PostgreSQL autorise tout le monde à appeler les fonctions : on ferme,
-- puis on ouvre aux seuls utilisateurs connectés, sauf la recharge.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.recharge_hebdomadaire() from authenticated;
revoke execute on function public.handle_new_user() from authenticated;
