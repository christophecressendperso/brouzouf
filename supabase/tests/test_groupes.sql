\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@exemple.fr'),
  ('00000000-0000-0000-0000-00000000000b', 'bruno@exemple.fr'),
  ('00000000-0000-0000-0000-00000000000c', 'chloe@exemple.fr');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.creer_groupe('Les potes') as g \gset
select public.code_invitation(:'g') as code \gset

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.rejoindre_groupe(:'code');
select public.rejoindre_groupe(:'code');  -- deuxième fois : sans effet
select count(*) = 2 as deux_membres from public.group_members where group_id = :'g';
select sum(amount) = 1000 as un_seul_credit_initial from public.wallet_transactions;

\set ON_ERROR_STOP 0
-- Écritures directes interdites
update public.group_members set balance = 999999;
insert into public.wallet_transactions (group_id, user_id, amount, kind) values (:'g', auth.uid(), 5000, 'gain');
select invite_code from public.groups;
select public.regenerer_invitation(:'g');      -- pas admin
select public.recharge_hebdomadaire();          -- réservé aux tâches planifiées
\set ON_ERROR_STOP 1

-- Chloé, hors du groupe, ne voit rien
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select count(*) = 0 as chloe_ne_voit_pas_le_groupe from public.groups;
select count(*) = 0 as chloe_ne_voit_pas_les_membres from public.group_members;
select count(*) = 1 as chloe_ne_voit_que_son_profil from public.profiles;

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.regenerer_invitation(:'g') <> :'code' as nouveau_code;
select public.retirer_membre(:'g', '00000000-0000-0000-0000-00000000000b');
select count(*) = 1 as bruno_retire from public.group_members where group_id = :'g';
select array_agg(competition_code order by competition_code) as interets from public.group_interests;

reset role;
update public.group_members set balance = 50;
select public.recharge_hebdomadaire() = 1 as une_recharge;
select balance = 150 as solde_recharge from public.group_members;
