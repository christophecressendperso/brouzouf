-- Un groupe peut suivre des équipes précises au sein d'un championnat.
-- Aucune équipe choisie pour un championnat = tous ses matchs.

create table public.group_teams (
  group_id uuid not null references public.groups (id) on delete cascade,
  competition_code text not null references public.competitions (code),
  team_name text not null,
  primary key (group_id, competition_code, team_name)
);

alter table public.group_teams enable row level security;
create policy "équipes suivies visibles par les membres" on public.group_teams
  for select to authenticated using (public.est_membre(group_id));
revoke insert, update, delete on public.group_teams from anon, authenticated;
revoke all on public.group_teams from anon;

-- Le match fait-il partie de ce que suit le groupe ?
create or replace function public.groupe_suit_match(p_group uuid, p_match uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.matches m
    join public.group_interests gi
      on gi.group_id = p_group and gi.competition_code = m.competition_code
    where m.id = p_match
      and (
        not exists (
          select 1 from public.group_teams t
          where t.group_id = p_group and t.competition_code = m.competition_code
        )
        or exists (
          select 1 from public.group_teams t
          where t.group_id = p_group and t.competition_code = m.competition_code
            and t.team_name in (m.home_team, m.away_team)
        )
      )
  )
$$;

-- L'administrateur règle les centres d'intérêt : championnats et équipes.
create or replace function public.definir_interets(p_group uuid, p_competitions text[], p_teams jsonb default '[]')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_admin(p_group) then raise exception 'Réservé à l''administrateur'; end if;
  if coalesce(array_length(p_competitions, 1), 0) = 0 then
    raise exception 'Choisis au moins un championnat';
  end if;

  delete from public.group_interests where group_id = p_group;
  insert into public.group_interests (group_id, competition_code)
  select p_group, c from unnest(p_competitions) c on conflict do nothing;

  delete from public.group_teams where group_id = p_group;
  insert into public.group_teams (group_id, competition_code, team_name)
  select p_group, t ->> 'competition', t ->> 'team'
  from jsonb_array_elements(p_teams) t
  where t ->> 'competition' = any (p_competitions)
  on conflict do nothing;
end $$;

-- parier() vérifie désormais aussi les équipes suivies.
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
  if not public.groupe_suit_match(p_group, p_match) then
    raise exception 'Ce groupe ne suit pas ce match';
  end if;
  if p_stake is null or p_stake < 10 or p_stake > 500 then
    raise exception 'La mise doit être entre 10 et 500 brouzoufs';
  end if;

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

revoke execute on all functions in schema public from public, anon;
grant execute on function public.definir_interets(uuid, text[], jsonb) to authenticated;
grant execute on function public.groupe_suit_match(uuid, uuid) to authenticated;
grant execute on function public.parier(uuid, uuid, text, integer, text, integer, integer) to authenticated;
