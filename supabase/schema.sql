-- EB do VicRed: schema completo. Rode no SQL Editor do Supabase (pode rodar de novo).

create table if not exists public.users (
  id               uuid primary key default gen_random_uuid(),
  discord_id       text not null,
  discord_username text not null,
  discord_avatar   text,
  roblox_user_id   bigint,
  roblox_username  text,
  rank_level       smallint not null default 0,
  enlisted_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint users_discord_id_key     unique (discord_id),
  constraint users_roblox_user_id_key unique (roblox_user_id),
  constraint users_discord_id_format  check (discord_id ~ '^[0-9]{15,22}$'),
  constraint users_roblox_id_positive check (roblox_user_id is null or roblox_user_id > 0),
  constraint users_rank_range         check (rank_level between 0 and 18)
);
create index if not exists users_roblox_username_idx  on public.users (lower(roblox_username));
create index if not exists users_discord_username_idx on public.users (lower(discord_username));

create table if not exists public.enlistment_requests (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null,
  status             text not null default 'PENDING',
  attendant_discord_id text,
  attendant_username text,
  approval_note      text,
  rejection_reason   text,
  created_at         timestamptz not null default now(),
  claimed_at         timestamptz,
  resolved_at        timestamptz,
  constraint enlistment_requests_user_fk foreign key (user_id) references public.users (id) on delete cascade,
  constraint enlistment_status_valid check (status in ('PENDING','IN_PROGRESS','APPROVED','REJECTED')),
  constraint enlistment_note_len check (char_length(approval_note) <= 300 and char_length(rejection_reason) <= 300),
  constraint enlistment_state_consistent check (
    (status = 'PENDING'     and claimed_at is null and resolved_at is null) or
    (status = 'IN_PROGRESS' and claimed_at is not null and attendant_discord_id is not null and resolved_at is null) or
    (status = 'APPROVED'    and resolved_at is not null) or
    (status = 'REJECTED'    and resolved_at is not null and rejection_reason is not null)
  )
);
-- Só um pedido aberto por usuário, mesmo com cliques simultâneos.
create unique index if not exists enlistment_one_open_per_user
  on public.enlistment_requests (user_id) where status in ('PENDING','IN_PROGRESS');
create index if not exists enlistment_status_created_idx on public.enlistment_requests (status, created_at);
create index if not exists enlistment_user_idx on public.enlistment_requests (user_id, created_at desc);
create index if not exists enlistment_attendant_idx
  on public.enlistment_requests (attendant_discord_id) where resolved_at is not null;

create table if not exists public.rank_audit_logs (
  id               bigint generated always as identity primary key,
  target_user_id   uuid not null,
  actor_discord_id text not null,
  actor_username   text not null,
  old_rank_level   smallint not null,
  new_rank_level   smallint not null,
  reason           text not null,
  created_at       timestamptz not null default now(),
  constraint audit_target_fk foreign key (target_user_id) references public.users (id) on delete restrict,
  constraint audit_reason_len check (char_length(reason) between 3 and 300),
  constraint audit_ranks_range check (old_rank_level between 0 and 18 and new_rank_level between 0 and 18)
);
create index if not exists audit_target_idx  on public.rank_audit_logs (target_user_id, created_at desc);
create index if not exists audit_created_idx on public.rank_audit_logs (created_at desc);
create index if not exists audit_actor_idx   on public.rank_audit_logs (actor_discord_id, created_at desc);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists users_touch_updated_at on public.users;
create trigger users_touch_updated_at before update on public.users
  for each row execute function public.touch_updated_at();

-- Operações que precisam ser atômicas. Erros de regra saem como 'APP:CODIGO'.

create or replace function public.link_roblox(p_user_id uuid, p_roblox_user_id bigint, p_roblox_username text)
returns public.users language plpgsql set search_path = '' as $$
declare u public.users;
begin
  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'APP:USER_NOT_FOUND'; end if;
  if u.roblox_user_id is not null and u.roblox_user_id <> p_roblox_user_id then
    raise exception 'APP:ROBLOX_MISMATCH';
  end if;
  if exists (select 1 from public.users where roblox_user_id = p_roblox_user_id and id <> p_user_id) then
    raise exception 'APP:ROBLOX_IN_USE';
  end if;
  begin
    update public.users set roblox_user_id = p_roblox_user_id, roblox_username = p_roblox_username
      where id = p_user_id returning * into u;
  exception when unique_violation then
    raise exception 'APP:ROBLOX_IN_USE';
  end;
  return u;
end $$;

create or replace function public.create_enlistment(p_user_id uuid)
returns public.enlistment_requests language plpgsql set search_path = '' as $$
declare u public.users; r public.enlistment_requests;
begin
  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'APP:USER_NOT_FOUND'; end if;
  if u.roblox_user_id is null then raise exception 'APP:ROBLOX_REQUIRED'; end if;
  if u.rank_level <> 0 then raise exception 'APP:NOT_CIVIL'; end if;
  begin
    insert into public.enlistment_requests (user_id) values (p_user_id) returning * into r;
  exception when unique_violation then
    raise exception 'APP:ALREADY_OPEN';
  end;
  return r;
end $$;

create or replace function public.claim_request(p_request_id uuid, p_actor_id text, p_actor_name text)
returns public.enlistment_requests language plpgsql set search_path = '' as $$
declare r public.enlistment_requests;
begin
  select * into r from public.enlistment_requests where id = p_request_id for update;
  if not found then raise exception 'APP:REQUEST_NOT_FOUND'; end if;
  if r.status <> 'PENDING' then raise exception 'APP:NOT_PENDING'; end if;
  if exists (select 1 from public.users where id = r.user_id and discord_id = p_actor_id) then
    raise exception 'APP:SELF_CHANGE';
  end if;
  update public.enlistment_requests
     set status = 'IN_PROGRESS', attendant_discord_id = p_actor_id,
         attendant_username = p_actor_name, claimed_at = now()
   where id = p_request_id returning * into r;
  return r;
end $$;

create or replace function public.release_request(p_request_id uuid, p_actor_id text, p_is_owner boolean)
returns public.enlistment_requests language plpgsql set search_path = '' as $$
declare r public.enlistment_requests;
begin
  select * into r from public.enlistment_requests where id = p_request_id for update;
  if not found then raise exception 'APP:REQUEST_NOT_FOUND'; end if;
  if r.status <> 'IN_PROGRESS' then raise exception 'APP:NOT_IN_PROGRESS'; end if;
  if r.attendant_discord_id <> p_actor_id and not p_is_owner then raise exception 'APP:NOT_YOURS'; end if;
  update public.enlistment_requests
     set status = 'PENDING', attendant_discord_id = null, attendant_username = null, claimed_at = null
   where id = p_request_id returning * into r;
  return r;
end $$;

create or replace function public.resolve_request(
  p_request_id uuid, p_actor_id text, p_actor_name text, p_is_owner boolean,
  p_approve boolean, p_note text
) returns public.enlistment_requests language plpgsql set search_path = '' as $$
declare r public.enlistment_requests; u public.users;
begin
  select * into r from public.enlistment_requests where id = p_request_id for update;
  if not found then raise exception 'APP:REQUEST_NOT_FOUND'; end if;
  if r.status <> 'IN_PROGRESS' then raise exception 'APP:NOT_IN_PROGRESS'; end if;
  if r.attendant_discord_id <> p_actor_id and not p_is_owner then raise exception 'APP:NOT_YOURS'; end if;

  if p_approve then
    select * into u from public.users where id = r.user_id for update;
    if u.rank_level <> 0 then raise exception 'APP:NOT_CIVIL'; end if;
    update public.users set rank_level = 2, enlisted_at = coalesce(enlisted_at, now()) where id = u.id;
    insert into public.rank_audit_logs
      (target_user_id, actor_discord_id, actor_username, old_rank_level, new_rank_level, reason)
    values (u.id, p_actor_id, p_actor_name, 0, 2,
            left('Recrutamento aprovado' || coalesce(': ' || nullif(p_note, ''), ''), 300));
    update public.enlistment_requests
       set status = 'APPROVED', approval_note = nullif(p_note, ''), resolved_at = now()
     where id = p_request_id returning * into r;
  else
    if coalesce(char_length(trim(p_note)), 0) < 3 then raise exception 'APP:REASON_REQUIRED'; end if;
    update public.enlistment_requests
       set status = 'REJECTED', rejection_reason = p_note, resolved_at = now()
     where id = p_request_id returning * into r;
  end if;
  return r;
end $$;

create or replace function public.change_rank(
  p_target_user_id uuid, p_actor_id text, p_actor_name text, p_is_owner boolean,
  p_new_level integer, p_reason text, p_attendant_max integer
) returns public.users language plpgsql set search_path = '' as $$
declare u public.users; v_old smallint;
begin
  if p_new_level < 0 or p_new_level > 18 then raise exception 'APP:INVALID_RANK'; end if;
  select * into u from public.users where id = p_target_user_id for update;
  if not found then raise exception 'APP:USER_NOT_FOUND'; end if;
  v_old := u.rank_level;
  if v_old = p_new_level then raise exception 'APP:SAME_RANK'; end if;
  if not p_is_owner then
    if u.discord_id = p_actor_id then raise exception 'APP:SELF_CHANGE'; end if;
    if p_new_level > p_attendant_max or v_old > p_attendant_max then raise exception 'APP:ABOVE_LIMIT'; end if;
  end if;
  update public.users
     set rank_level = p_new_level,
         enlisted_at = case when p_new_level > 0 then coalesce(enlisted_at, now()) else enlisted_at end
   where id = u.id returning * into u;
  insert into public.rank_audit_logs
    (target_user_id, actor_discord_id, actor_username, old_rank_level, new_rank_level, reason)
  values (u.id, p_actor_id, p_actor_name, v_old, p_new_level, p_reason);
  return u;
end $$;

create or replace function public.attendant_stats()
returns table (
  attendant_discord_id text, attendant_username text,
  total bigint, approved bigint, rejected bigint,
  avg_wait_seconds double precision, avg_handle_seconds double precision
) language sql stable set search_path = '' as $$
  select r.attendant_discord_id,
         (array_agg(r.attendant_username order by r.resolved_at desc))[1],
         count(*),
         count(*) filter (where r.status = 'APPROVED'),
         count(*) filter (where r.status = 'REJECTED'),
         avg(extract(epoch from (r.claimed_at - r.created_at)))::double precision,
         avg(extract(epoch from (r.resolved_at - r.claimed_at)))::double precision
    from public.enlistment_requests r
   where r.status in ('APPROVED','REJECTED')
   group by r.attendant_discord_id
   order by count(*) desc
$$;

-- Acesso: somente o backend (service_role). RLS ligado e sem políticas = anon/authenticated não leem nada.
alter table public.users               enable row level security;
alter table public.enlistment_requests enable row level security;
alter table public.rank_audit_logs     enable row level security;

revoke all on public.users, public.enlistment_requests, public.rank_audit_logs from anon, authenticated, service_role;
grant usage on schema public to service_role;
grant select, insert, update on public.users to service_role;
grant select, insert, update on public.enlistment_requests to service_role;
-- O log de auditoria é só de inclusão: o backend não consegue editar nem apagar.
grant select, insert on public.rank_audit_logs to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on function
  public.link_roblox(uuid, bigint, text),
  public.create_enlistment(uuid),
  public.claim_request(uuid, text, text),
  public.release_request(uuid, text, boolean),
  public.resolve_request(uuid, text, text, boolean, boolean, text),
  public.change_rank(uuid, text, text, boolean, integer, text, integer),
  public.attendant_stats()
from public, anon, authenticated;

grant execute on function
  public.link_roblox(uuid, bigint, text),
  public.create_enlistment(uuid),
  public.claim_request(uuid, text, text),
  public.release_request(uuid, text, boolean),
  public.resolve_request(uuid, text, text, boolean, boolean, text),
  public.change_rank(uuid, text, text, boolean, integer, text, integer),
  public.attendant_stats()
to service_role;

notify pgrst, 'reload schema';
