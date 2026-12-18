create table public.support_sessions (
  fingerprint text primary key check (length(fingerprint) = 64),
  user_id uuid not null references public.support_admins(user_id) on delete cascade,
  expires_at timestamptz not null
);
create index support_sessions_expiry on public.support_sessions(expires_at);
create index support_sessions_user on public.support_sessions(user_id);
alter table public.support_sessions enable row level security;

insert into public.support_sessions(fingerprint,user_id,expires_at)
select single_session_fingerprint,user_id,single_session_expires_at
from public.support_admins
where active and single_session_fingerprint is not null and single_session_expires_at>now()
on conflict do nothing;

do $$
begin
  if exists (select 1 from pg_roles where rolname='anon') then
    revoke all on public.support_sessions from anon, authenticated;
  end if;
end $$;
