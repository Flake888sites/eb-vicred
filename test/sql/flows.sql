-- Teste do schema num PostgreSQL local (não rode no Supabase de produção).
\set ON_ERROR_STOP on
create schema if not exists t_eb;

create or replace function t_eb.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_code in sqlerrm) > 0 then raise notice 'ok   erro esperado: %', p_code; return; end if;
    raise exception 'esperava %, veio: %', p_code, sqlerrm;
  end;
  raise exception 'esperava erro %, mas não houve erro', p_code;
end $$;

grant usage on schema t_eb to service_role, anon;
set role service_role;

insert into public.users (id, discord_id, discord_username) values
  ('00000000-0000-0000-0000-000000000001', '100000000000000001', 'civil'),
  ('00000000-0000-0000-0000-000000000002', '100000000000000002', 'outro'),
  ('00000000-0000-0000-0000-000000000009', '100000000000000009', 'atendente');

select t_eb.expect_error($q$select public.create_enlistment('00000000-0000-0000-0000-000000000001')$q$, 'APP:ROBLOX_REQUIRED');
select public.link_roblox('00000000-0000-0000-0000-000000000001', 555, 'Recruta_Um');
select t_eb.expect_error($q$select public.link_roblox('00000000-0000-0000-0000-000000000002', 555, 'x')$q$, 'APP:ROBLOX_IN_USE');
select t_eb.expect_error($q$select public.link_roblox('00000000-0000-0000-0000-000000000001', 556, 'x')$q$, 'APP:ROBLOX_MISMATCH');

select public.create_enlistment('00000000-0000-0000-0000-000000000001');
select t_eb.expect_error($q$select public.create_enlistment('00000000-0000-0000-0000-000000000001')$q$, 'APP:ALREADY_OPEN');

select id as req from public.enlistment_requests \gset
select t_eb.expect_error(format('select public.resolve_request(%L, ''100000000000000009'', ''a'', false, true, null)', :'req'), 'APP:NOT_IN_PROGRESS');
select t_eb.expect_error(format('select public.claim_request(%L, ''100000000000000001'', ''civil'')', :'req'), 'APP:SELF_CHANGE');
select public.claim_request(:'req', '100000000000000009', 'atendente');
select t_eb.expect_error(format('select public.claim_request(%L, ''100000000000000002'', ''b'')', :'req'), 'APP:NOT_PENDING');
select t_eb.expect_error(format('select public.resolve_request(%L, ''100000000000000002'', ''b'', false, true, null)', :'req'), 'APP:NOT_YOURS');
select t_eb.expect_error(format('select public.resolve_request(%L, ''100000000000000009'', ''a'', false, false, '''')', :'req'), 'APP:REASON_REQUIRED');
select public.resolve_request(:'req', '100000000000000009', 'atendente', false, true, 'print no canal');

do $$ begin
  assert (select rank_level from public.users where discord_id = '100000000000000001') = 2, 'deveria ser Recruta';
  assert (select enlisted_at is not null from public.users where discord_id = '100000000000000001'), 'sem data de entrada';
  assert (select count(*) from public.rank_audit_logs where old_rank_level = 0 and new_rank_level = 2) = 1, 'sem auditoria';
  assert (select approved from public.attendant_stats()) = 1, 'estatística errada';
end $$;

select t_eb.expect_error($q$select public.create_enlistment('00000000-0000-0000-0000-000000000001')$q$, 'APP:NOT_CIVIL');
select public.change_rank('00000000-0000-0000-0000-000000000001', '100000000000000009', 'atendente', false, 7, 'ticket 12', 14);
select t_eb.expect_error($q$select public.change_rank('00000000-0000-0000-0000-000000000001', '100000000000000009', 'a', false, 7, 'ticket', 14)$q$, 'APP:SAME_RANK');
select t_eb.expect_error($q$select public.change_rank('00000000-0000-0000-0000-000000000001', '100000000000000009', 'a', false, 15, 'ticket', 14)$q$, 'APP:ABOVE_LIMIT');
select t_eb.expect_error($q$select public.change_rank('00000000-0000-0000-0000-000000000009', '100000000000000009', 'a', false, 5, 'ticket', 18)$q$, 'APP:SELF_CHANGE');
select public.change_rank('00000000-0000-0000-0000-000000000009', '100000000000000009', 'dono', true, 18, 'dono do jogo', 14);
select t_eb.expect_error($q$update public.rank_audit_logs set reason = 'apagado'$q$, 'permission denied');
select t_eb.expect_error($q$delete from public.rank_audit_logs$q$, 'permission denied');

reset role;
set role anon;
select t_eb.expect_error($q$select * from public.users$q$, 'permission denied');
select t_eb.expect_error($q$select public.attendant_stats()$q$, 'permission denied');
reset role;
\echo TODOS OS TESTES DE SQL PASSARAM
