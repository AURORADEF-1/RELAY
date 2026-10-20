create or replace function public.asset_inbox_page(p_kind text default null,p_unread boolean default false,p_before timestamptz default null,p_offset integer default 0)
returns table(id uuid,machine_id uuid,provider text,kind text,title text,detail text,occurred_at timestamptz,created_at timestamptz,payload jsonb,read_at timestamptz,acknowledged_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select e.id,e.machine_id,e.provider,e.kind,e.title,e.detail,e.occurred_at,e.created_at,e.payload,s.read_at,s.acknowledged_at
 from public.asset_inbox_current_events(p_before) e left join public.asset_event_status s on s.event_id=e.id
 where e.kind<>'movement' and e.title<>'Fault check unavailable' and (p_kind is null or e.kind=p_kind) and (not p_unread or s.event_id is null)
 order by e.created_at desc,e.id limit 51 offset least(greatest(p_offset,0),10000);
$$;

create or replace function public.asset_inbox_unread_count() returns bigint
language sql stable security invoker set search_path='' as $$
 select count(*) from public.asset_inbox_current_events(now()) e where e.kind<>'movement' and e.title<>'Fault check unavailable' and not exists (
  select 1 from public.asset_event_status s where s.event_id=e.id
 );
$$;

create or replace function public.asset_inbox_acknowledge_all()
returns bigint language sql security invoker set search_path='' as $$
 with applied as (
  insert into public.asset_event_status(event_id,read_at,read_by,acknowledged_at,acknowledged_by)
  select e.id,now(),(select auth.uid()),now(),(select auth.uid())
  from public.asset_inbox_current_events(now()) e where e.kind<>'movement' and e.title<>'Fault check unavailable'
  on conflict(event_id) do update set
   read_at=coalesce(public.asset_event_status.read_at,excluded.read_at),
   read_by=coalesce(public.asset_event_status.read_by,excluded.read_by),
   acknowledged_at=excluded.acknowledged_at,
   acknowledged_by=excluded.acknowledged_by
  returning 1
 ) select count(*) from applied;
$$;
