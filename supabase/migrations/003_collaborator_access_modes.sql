alter table public.support_admins
  add column access_mode text not null default 'permanent',
  add column single_used_at timestamptz,
  add column single_session_fingerprint text,
  add column single_session_expires_at timestamptz,
  add constraint support_admin_access_mode check (
    (access_mode = 'permanent' and single_used_at is null and single_session_fingerprint is null)
    or (access_mode = 'single_session' and not is_owner)
  ),
  add constraint support_admin_single_session check (
    (single_session_fingerprint is null and single_session_expires_at is null)
    or (single_session_fingerprint is not null and single_session_expires_at is not null
      and single_used_at is not null)
  );

create unique index support_admin_single_session_fingerprint
  on public.support_admins (single_session_fingerprint)
  where single_session_fingerprint is not null;
