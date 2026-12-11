create table public.asset_event_notes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.asset_events(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  author_name text not null,
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index asset_event_notes_event_time on public.asset_event_notes(event_id,created_at,id);
alter table public.asset_event_notes enable row level security;
revoke all on public.asset_event_notes from anon,authenticated;
grant select,insert on public.asset_event_notes to authenticated;
grant all on public.asset_event_notes to service_role;

create policy asset_event_notes_admin_read on public.asset_event_notes
for select to authenticated using (
  exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
);

create policy asset_event_notes_admin_insert on public.asset_event_notes
for insert to authenticated with check (
  created_by=(select auth.uid()) and
  exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
);
