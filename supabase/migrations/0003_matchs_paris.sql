-- Étape 3 : matchs, paris, règlement automatique.

alter table public.competitions add column if not exists external_ref text;

-- ---------------------------------------------------------------------------
-- Matchs (alimentés par l'import automatique, jamais par l'appli)
-- ---------------------------------------------------------------------------
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  competition_code text not null references public.competitions (code),
  external_id text not null,
  home_team text not null,
  away_team text not null,
  kickoff_at timestamptz not null,
  status text not null default 'a_venir'
    check (status in ('a_venir', 'en_cours', 'termine', 'reporte', 'annule')),
  home_score integer,
  away_score integer,
  settled_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (competition_code, external_id)
);

create index matches_kickoff_idx on public.matches (kickoff_at);

-- Date du dernier import, pour ne pas dépasser les quotas des API.
create table public.import_state (
  key text primary key,
  last_run timestamptz not null
);

-- ---------------------------------------------------------------------------
-- Paris
-- ---------------------------------------------------------------------------
create table public.bets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  user_id uuid not null,
  match_id uuid not null references public.matches (id),
  kind text not null check (kind in ('vainqueur', 'score')),
  pick text check (pick in ('1', 'N', '2')),
  home_score integer check (home_score between 0 and 200),
  away_score integer check (away_score between 0 and 200),
  stake integer not null check (stake between 10 and 500),
  payout integer,
  status text not null default 'en_cours'
    check (status in ('en_cours', 'gagne', 'perdu', 'rembourse')),
  created_at timestamptz not null default now(),
  -- Un seul pari par joueur, par match et par groupe.
  unique (group_id, user_id, match_id),
  foreign key (group_id, user_id) references public.group_members (group_id, user_id) on delete cascade,
  check (
    (kind = 'vainqueur' and pick is not null and home_score is null and away_score is null)
    or (kind = 'score' and pick is null and home_score is not null and away_score is not null)
  )
);

create index bets_match_idx on public.bets (match_id);

alter table public.matches enable row level security;
alter table public.import_state enable row level security;
alter table public.bets enable row level security;

create policy "matchs visibles" on public.matches
  for select to authenticated using (true);

-- Son propre pari est toujours visible ; ceux des autres membres seulement
-- après le coup d'envoi, pour qu'on ne puisse pas copier.
create policy "paris visibles" on public.bets
  for select to authenticated using (
    user_id = auth.uid()
    or (
      public.est_membre(group_id)
      and exists (select 1 from public.matches m where m.id = match_id and m.kickoff_at <= now())
    )
  );

revoke insert, update, delete on public.matches, public.import_state, public.bets from anon, authenticated;
revoke all on public.matches, public.import_state, public.bets from anon;
revoke select on public.import_state from authenticated;

-- ---------------------------------------------------------------------------
-- Déposer un pari (définitif)
-- ---------------------------------------------------------------------------
create or replace function public.parier(
  p_group uuid,
  p_match uuid,
  p_kind text,
  p_stake integer,
  p_pick text default null,
  p_home integer default null,
  p_away integer default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_match public.matches%rowtype;
  v_balance integer;
  v_bet uuid;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;

  select * into v_match from public.matches where id = p_match;
  if not found then raise exception 'Match introuvable'; end if;
  if v_match.status <> 'a_venir' or v_match.kickoff_at <= now() then
    raise exception 'Les paris sont fermés pour ce match';
  end if;
  if v_match.kickoff_at > now() + interval '7 days' then
    raise exception 'Ce match est trop loin, les paris ouvrent 7 jours avant';
  end if;
  if not exists (
    select 1 from public.group_interests
    where group_id = p_group and competition_code = v_match.competition_code
  ) then
    raise exception 'Ce groupe ne suit pas cette compétition';
  end if;
  if p_stake is null or p_stake < 10 or p_stake > 500 then
    raise exception 'La mise doit être entre 10 et 500 brouzoufs';
  end if;

  -- Verrouille la ligne du portefeuille pour éviter deux paris simultanés.
  select balance into v_balance from public.group_members
  where group_id = p_group and user_id = auth.uid()
  for update;
  if not found then raise exception 'Tu n''es pas membre de ce groupe'; end if;
  if v_balance < p_stake then raise exception 'Solde insuffisant'; end if;

  if exists (select 1 from public.bets where group_id = p_group and user_id = auth.uid() and match_id = p_match) then
    raise exception 'Tu as déjà parié sur ce match dans ce groupe';
  end if;

  if p_kind = 'vainqueur' then
    insert into public.bets (group_id, user_id, match_id, kind, pick, stake)
    values (p_group, auth.uid(), p_match, 'vainqueur', p_pick, p_stake)
    returning id into v_bet;
  elsif p_kind = 'score' then
    insert into public.bets (group_id, user_id, match_id, kind, home_score, away_score, stake)
    values (p_group, auth.uid(), p_match, 'score', p_home, p_away, p_stake)
    returning id into v_bet;
  else
    raise exception 'Type de pari inconnu';
  end if;

  update public.group_members set balance = balance - p_stake
  where group_id = p_group and user_id = auth.uid();

  insert into public.wallet_transactions (group_id, user_id, amount, kind, reference)
  values (p_group, auth.uid(), -p_stake, 'mise', v_bet);

  return v_bet;
end $$;

-- ---------------------------------------------------------------------------
-- Règlement
-- ---------------------------------------------------------------------------

-- Verse un montant à un pari et met à jour le portefeuille et l'historique.
create or replace function public._verser(p_bet uuid, p_amount integer, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v public.bets%rowtype;
begin
  update public.bets set payout = p_amount, status = p_status
  where id = p_bet returning * into v;
  if p_amount > 0 then
    update public.group_members set balance = balance + p_amount
    where group_id = v.group_id and user_id = v.user_id;
    insert into public.wallet_transactions (group_id, user_id, amount, kind, reference)
    values (v.group_id, v.user_id, p_amount,
            case when p_status = 'rembourse' then 'remboursement' else 'gain' end, p_bet);
  end if;
end $$;

-- Règle une cagnotte : un groupe, un match, un type de pari.
-- p_winners : les paris gagnants. La cagnotte est partagée au prorata des mises ;
-- l'arrondi restant va au plus gros gagnant.
create or replace function public._regler_cagnotte(p_group uuid, p_match uuid, p_kind text, p_winners uuid[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pot integer;
  v_count integer;
  v_win_stake integer;
  v_distributed integer := 0;
  r record;
  v_top uuid;
begin
  select coalesce(sum(stake), 0), count(*) into v_pot, v_count
  from public.bets
  where group_id = p_group and match_id = p_match and kind = p_kind and status = 'en_cours';

  if v_count = 0 then return; end if;

  -- Un seul parieur, ou aucun gagnant : tout le monde est remboursé.
  if v_count = 1 or coalesce(array_length(p_winners, 1), 0) = 0 then
    for r in select id, stake from public.bets
             where group_id = p_group and match_id = p_match and kind = p_kind and status = 'en_cours'
    loop
      perform public._verser(r.id, r.stake, 'rembourse');
    end loop;
    return;
  end if;

  select sum(stake) into v_win_stake from public.bets where id = any (p_winners);

  for r in select id, stake from public.bets
           where id = any (p_winners) order by stake desc, created_at
  loop
    if v_top is null then v_top := r.id; end if;
    perform public._verser(r.id, (v_pot * r.stake) / v_win_stake, 'gagne');
    v_distributed := v_distributed + (v_pot * r.stake) / v_win_stake;
  end loop;

  if v_pot > v_distributed then
    update public.bets set payout = payout + (v_pot - v_distributed) where id = v_top;
    update public.group_members gm set balance = balance + (v_pot - v_distributed)
    from public.bets b where b.id = v_top and gm.group_id = b.group_id and gm.user_id = b.user_id;
    update public.wallet_transactions set amount = amount + (v_pot - v_distributed)
    where id = (select max(id) from public.wallet_transactions where reference = v_top and kind = 'gain');
  end if;

  update public.bets set payout = 0, status = 'perdu'
  where group_id = p_group and match_id = p_match and kind = p_kind and status = 'en_cours';
end $$;

create or replace function public.regler_match(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.matches%rowtype;
  g uuid;
  v_result text;
  v_best_dist integer;
  v_best_ok boolean;
  v_winners uuid[];
  r record;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.settled_at is not null then return; end if;

  if m.status in ('reporte', 'annule') then
    for r in select id, stake from public.bets where match_id = p_match and status = 'en_cours' loop
      perform public._verser(r.id, r.stake, 'rembourse');
    end loop;
    update public.matches set settled_at = now() where id = p_match;
    return;
  end if;

  if m.status <> 'termine' or m.home_score is null or m.away_score is null then return; end if;

  v_result := case when m.home_score > m.away_score then '1'
                   when m.home_score < m.away_score then '2' else 'N' end;

  for g in select distinct group_id from public.bets where match_id = p_match and status = 'en_cours' loop
    -- Pari Vainqueur : bonne réponse ou non.
    select array_agg(id) into v_winners from public.bets
    where group_id = g and match_id = p_match and kind = 'vainqueur' and status = 'en_cours' and pick = v_result;
    perform public._regler_cagnotte(g, p_match, 'vainqueur', v_winners);

    -- Pari Score : plus petite distance, puis bon vainqueur.
    select min(abs(home_score - m.home_score) + abs(away_score - m.away_score)) into v_best_dist
    from public.bets where group_id = g and match_id = p_match and kind = 'score' and status = 'en_cours';

    if v_best_dist is not null then
      select bool_or(sign(home_score - away_score) = sign(m.home_score - m.away_score)) into v_best_ok
      from public.bets
      where group_id = g and match_id = p_match and kind = 'score' and status = 'en_cours'
        and abs(home_score - m.home_score) + abs(away_score - m.away_score) = v_best_dist;

      select array_agg(id) into v_winners from public.bets
      where group_id = g and match_id = p_match and kind = 'score' and status = 'en_cours'
        and abs(home_score - m.home_score) + abs(away_score - m.away_score) = v_best_dist
        and (not v_best_ok or sign(home_score - away_score) = sign(m.home_score - m.away_score));
      perform public._regler_cagnotte(g, p_match, 'score', v_winners);
    end if;
  end loop;

  update public.matches set settled_at = now() where id = p_match;
end $$;

create or replace function public.regler_matchs() returns integer
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n integer := 0;
begin
  for r in select id from public.matches
           where settled_at is null and status in ('termine', 'reporte', 'annule')
  loop
    perform public.regler_match(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Seul parier() est ouvert aux joueurs ; le règlement est réservé à l'import (clé serveur).
revoke execute on all functions in schema public from public, anon;
revoke execute on function public._verser(uuid, integer, text) from authenticated;
revoke execute on function public._regler_cagnotte(uuid, uuid, text, uuid[]) from authenticated;
revoke execute on function public.regler_match(uuid) from authenticated;
revoke execute on function public.regler_matchs() from authenticated;
grant execute on function public.parier(uuid, uuid, text, integer, text, integer, integer) to authenticated;
