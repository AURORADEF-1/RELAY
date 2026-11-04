-- READY labels are now explicitly requested by Stores. This avoids wasting labels
-- for counter sales and internal jobs while still allowing multi-package jobs.
drop trigger if exists queue_ready_ticket_label on public.tickets;

create or replace function public.queue_ticket_labels(
  p_ticket_id uuid,
  p_quantity integer default 1
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_ticket public.tickets;
  print_station_user_id uuid;
  new_batch_id uuid := gen_random_uuid();
  copy_number integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles profile
    where profile.id = auth.uid() and profile.role = 'admin'
  ) then
    raise exception using errcode = '42501', message = 'Administrator access is required to print labels.';
  end if;

  if p_quantity is null or p_quantity < 1 or p_quantity > 50 then
    raise exception using errcode = '22023', message = 'Choose between 1 and 50 labels.';
  end if;

  select ticket.* into target_ticket
  from public.tickets ticket
  where ticket.id = p_ticket_id and ticket.status = 'READY';

  if target_ticket.id is null then
    raise exception using errcode = '22023', message = 'Labels can only be printed for a READY job.';
  end if;

  select station.user_id into print_station_user_id
  from public.label_print_stations station
  where station.enabled and station.is_default
  order by station.auto_print desc, station.created_at
  limit 1;

  if print_station_user_id is null then
    raise exception using errcode = '55000', message = 'No enabled default label printer is available.';
  end if;

  for copy_number in 1..p_quantity loop
    insert into public.label_print_jobs (
      ticket_id, target_user_id, label_batch_id, job_number, machine_reference,
      bin_location, request_summary, unit_index, unit_total, ready_at
    ) values (
      target_ticket.id,
      print_station_user_id,
      new_batch_id,
      coalesce(nullif(btrim(target_ticket.job_number), ''), 'TBC'),
      coalesce(nullif(btrim(target_ticket.machine_reference), ''), nullif(btrim(target_ticket.machine_number), '')),
      coalesce(nullif(btrim(target_ticket.bin_location), ''), 'COUNTER'),
      coalesce(nullif(btrim(target_ticket.request_summary), ''), nullif(btrim(target_ticket.request_details), '')),
      copy_number,
      p_quantity,
      coalesce(target_ticket.ready_at, now())
    );
  end loop;

  return p_quantity;
end;
$$;

revoke all on function public.queue_ticket_labels(uuid, integer) from public, anon;
grant execute on function public.queue_ticket_labels(uuid, integer) to authenticated;

comment on function public.queue_ticket_labels(uuid, integer) is
  'Queues an administrator-selected number of labels for a READY ticket; READY transitions no longer auto-print.';
