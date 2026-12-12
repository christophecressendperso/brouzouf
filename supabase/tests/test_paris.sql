\set ON_ERROR_STOP 1
-- A (Alice), B (Bruno), C (Chloé), D (David) dans un même groupe.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@exemple.fr'),
  ('00000000-0000-0000-0000-00000000000b', 'bruno@exemple.fr'),
  ('00000000-0000-0000-0000-00000000000c', 'chloe@exemple.fr'),
  ('00000000-0000-0000-0000-00000000000d', 'david@exemple.fr');

insert into public.matches (id, competition_code, external_id, home_team, away_team, kickoff_at) values
  ('11111111-0000-0000-0000-000000000001', 'FL1', 'm1', 'PSG', 'OM', now() + interval '2 days'),
  ('11111111-0000-0000-0000-000000000002', 'FL1', 'm2', 'Lyon', 'Lens', now() + interval '10 days'),
  ('11111111-0000-0000-0000-000000000003', 'TOP14', 'm3', 'Toulouse', 'Racing', now() + interval '1 day');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.creer_groupe('Les potes', array['FL1']) as g \gset
select public.code_invitation(:'g') as code \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b'; select public.rejoindre_groupe(:'code') \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c'; select public.rejoindre_groupe(:'code') \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d'; select public.rejoindre_groupe(:'code') \gset

-- Exemple du document : PSG-OM, Vainqueur
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.parier(:'g', '11111111-0000-0000-0000-000000000001', 'vainqueur', 100, '1') is not null as ok_a;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.parier(:'g', '11111111-0000-0000-0000-000000000001', 'vainqueur', 50, '1') is not null as ok_b;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select public.parier(:'g', '11111111-0000-0000-0000-000000000001', 'vainqueur', 100, '2') is not null as ok_c;
-- David parie sur le score
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select public.parier(:'g', '11111111-0000-0000-0000-000000000001', 'score', 50, null, 3, 1) is not null as ok_d;

-- Avant le coup d'envoi, David ne voit que son pari
select count(*) = 1 as d_voit_seulement_son_pari from public.bets;

\set ON_ERROR_STOP 0
select public.parier(:'g', '11111111-0000-0000-0000-000000000001', 'vainqueur', 50, '1');   -- deuxième pari
select public.parier(:'g', '11111111-0000-0000-0000-000000000002', 'vainqueur', 50, '1');   -- trop loin
select public.parier(:'g', '11111111-0000-0000-0000-000000000003', 'vainqueur', 50, '1');   -- Top 14 non suivi
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select public.parier(:'g', '11111111-0000-0000-0000-000000000003', 'vainqueur', 5, '1');    -- mise trop basse
update public.bets set pick = '1';                                                          -- modifier
delete from public.bets;                                                                    -- supprimer
select public.regler_matchs();                                                              -- réservé au serveur
\set ON_ERROR_STOP 1

-- Fin du match : PSG 2-1
reset role;
update public.matches set status = 'termine', home_score = 2, away_score = 1, kickoff_at = now() - interval '2 hours'
where id = '11111111-0000-0000-0000-000000000001';
set role service_role;
select public.regler_matchs() = 1 as un_match_regle;
reset role;

select p.display_name, gm.balance from public.group_members gm join public.profiles p on p.id = gm.user_id order by 1;
-- Cagnotte Vainqueur 250 (A 100 + B 50 + C 100) : A 166 + 1 d'arrondi, B 83. David, seul sur le score, est remboursé.
select bool_and(case p.display_name when 'alice' then balance = 1067 when 'bruno' then balance = 1033
                 when 'chloe' then balance = 900 when 'david' then balance = 1000 end) as soldes_ok
from public.group_members gm join public.profiles p on p.id = gm.user_id;
select sum(amount) = sum(amount) filter (where true) and
       (select sum(balance) from public.group_members) = (select sum(amount) from public.wallet_transactions) as historique_coherent
from public.wallet_transactions;

-- Après le coup d'envoi, les membres voient les paris des autres
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select count(*) = 4 as d_voit_tous_les_paris from public.bets;
reset role;

-- Score exact : distance puis bon vainqueur. Résultat 2-1.
insert into public.matches (id, competition_code, external_id, home_team, away_team, kickoff_at) values
  ('11111111-0000-0000-0000-000000000004', 'FL1', 'm4', 'Nice', 'Monaco', now() + interval '1 day');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.parier(:'g', '11111111-0000-0000-0000-000000000004', 'score', 100, null, 1, 1) is not null; -- distance 1, nul
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.parier(:'g', '11111111-0000-0000-0000-000000000004', 'score', 100, null, 3, 1) is not null; -- distance 1, bon vainqueur
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select public.parier(:'g', '11111111-0000-0000-0000-000000000004', 'score', 100, null, 0, 0) is not null; -- distance 3
reset role;
update public.matches set status = 'termine', home_score = 2, away_score = 1 where id = '11111111-0000-0000-0000-000000000004';
set role service_role;
select public.regler_matchs() = 1;
reset role;
select payout = 300 and status = 'gagne' as bruno_gagne_au_bon_vainqueur from public.bets
where match_id = '11111111-0000-0000-0000-000000000004' and user_id = '00000000-0000-0000-0000-00000000000b';
select (select sum(balance) from public.group_members) = (select sum(amount) from public.wallet_transactions) as historique_coherent_2;
-- Pas de double règlement
set role service_role; select public.regler_matchs() = 0 as rien_a_regler; reset role;

-- Équipes suivies : le groupe ne suit plus que le PSG en Ligue 1
insert into public.matches (id, competition_code, external_id, home_team, away_team, kickoff_at) values
  ('11111111-0000-0000-0000-000000000005', 'FL1', 'm5', 'PSG', 'Lille', now() + interval '1 day'),
  ('11111111-0000-0000-0000-000000000006', 'FL1', 'm6', 'Rennes', 'Brest', now() + interval '1 day');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.definir_interets(:'g', array['FL1'], '[{"competition":"FL1","team":"PSG"}]');
select public.groupe_suit_match(:'g', '11111111-0000-0000-0000-000000000005') as suit_psg;
select not public.groupe_suit_match(:'g', '11111111-0000-0000-0000-000000000006') as ne_suit_pas_rennes;
\set ON_ERROR_STOP 0
select public.parier(:'g', '11111111-0000-0000-0000-000000000006', 'vainqueur', 50, '1');  -- match non suivi
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.definir_interets(:'g', array['FL1', 'TOP14']);                               -- pas admin
\set ON_ERROR_STOP 1
reset role;
