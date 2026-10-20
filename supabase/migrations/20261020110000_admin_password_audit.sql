create table if not exists public.admin_user_security_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('password_reset')),
  created_at timestamptz not null default now()
);

create index if not exists admin_user_security_audit_target_created
  on public.admin_user_security_audit(target_user_id, created_at desc);

alter table public.admin_user_security_audit enable row level security;
revoke all on public.admin_user_security_audit from public, anon, authenticated;
grant select, insert on public.admin_user_security_audit to service_role;

comment on table public.admin_user_security_audit is
  'Security audit events for administrator-managed user credentials. Password values are never stored.';
