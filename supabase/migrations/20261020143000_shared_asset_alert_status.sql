create table public.asset_event_status (
  event_id uuid primary key references public.asset_events(id) on delete cascade,
  read_at timestamptz not null default now(),
  read_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.profiles(id) on delete set null
);

insert into public.asset_event_status(event_id,read_at,read_by,acknowledged_at,acknowledged_by)
select distinct on (event_id) event_id,read_at,user_id,acknowledged_at,
  case when acknowledged_at is null then null else user_id end
from public.asset_event_receipts
order by event_id,acknowledged_at desc nulls last,read_at desc;

alter table public.asset_event_status enable row level security;
revoke all on public.asset_event_status from anon,authenticated;
grant select,insert,update on public.asset_event_status to authenticated;
grant all on public.asset_event_status to service_role;

create policy asset_event_status_admin_read on public.asset_event_status
for select to authenticated using (
  exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
);
create policy asset_event_status_admin_insert on public.asset_event_status
for insert to authenticated with check (
  exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
);
create policy asset_event_status_admin_update on public.asset_event_status
for update to authenticated using (
  exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
) with check (
  exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
);

create or replace function public.asset_inbox_page(p_kind text default null,p_unread boolean default false,p_before timestamptz default null,p_offset integer default 0)
returns table(id uuid,machine_id uuid,provider text,kind text,title text,detail text,occurred_at timestamptz,created_at timestamptz,payload jsonb,read_at timestamptz,acknowledged_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select e.id,e.machine_id,e.provider,e.kind,e.title,e.detail,e.occurred_at,e.created_at,e.payload,s.read_at,s.acknowledged_at
 from public.asset_inbox_current_events(p_before) e left join public.asset_event_status s on s.event_id=e.id
 where (p_kind is null or e.kind=p_kind) and (not p_unread or s.event_id is null)
 order by e.created_at desc,e.id limit 51 offset least(greatest(p_offset,0),10000);
$$;

create or replace function public.asset_inbox_unread_count() returns bigint
language sql stable security invoker set search_path='' as $$
 select count(*) from public.asset_inbox_current_events(now()) e where not exists (
  select 1 from public.asset_event_status s where s.event_id=e.id
 );
$$;

create or replace function public.asset_inbox_acknowledge_all()
returns bigint language sql security invoker set search_path='' as $$
 with applied as (
  insert into public.asset_event_status(event_id,read_at,read_by,acknowledged_at,acknowledged_by)
  select e.id,now(),(select auth.uid()),now(),(select auth.uid())
  from public.asset_inbox_current_events(now()) e
  on conflict(event_id) do update set
   read_at=coalesce(public.asset_event_status.read_at,excluded.read_at),
   read_by=coalesce(public.asset_event_status.read_by,excluded.read_by),
   acknowledged_at=excluded.acknowledged_at,
   acknowledged_by=excluded.acknowledged_by
  returning 1
 ) select count(*) from applied;
$$;

revoke all on function public.asset_inbox_page(text,boolean,timestamptz,integer),function public.asset_inbox_unread_count(),function public.asset_inbox_acknowledge_all() from public,anon;
grant execute on function public.asset_inbox_page(text,boolean,timestamptz,integer),function public.asset_inbox_unread_count(),function public.asset_inbox_acknowledge_all() to authenticated;
