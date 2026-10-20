create or replace function public.asset_inbox_acknowledge_all()
returns bigint
language sql
security invoker
set search_path = ''
as $$
  with applied as (
    insert into public.asset_event_receipts(event_id,user_id,read_at,acknowledged_at)
    select e.id,(select auth.uid()),now(),now()
    from public.asset_inbox_current_events(now()) e
    on conflict(event_id,user_id) do update
      set read_at=coalesce(public.asset_event_receipts.read_at,excluded.read_at),
          acknowledged_at=excluded.acknowledged_at
    returning 1
  )
  select count(*) from applied;
$$;

revoke all on function public.asset_inbox_acknowledge_all() from public,anon;
grant execute on function public.asset_inbox_acknowledge_all() to authenticated;
