alter table public.support_admins
  add column email text,
  add column is_owner boolean not null default false,
  add column active boolean not null default true,
  add column permissions text[] not null default '{}',
  add column activation_hash text,
  add column activation_expires timestamptz;

update public.support_admins set is_owner=true;

create unique index support_admin_email on public.support_admins (lower(email)) where email is not null;
create unique index support_admin_activation on public.support_admins (activation_hash) where activation_hash is not null;

alter table public.support_admins
  add constraint support_admin_permissions check (
    permissions <@ array['reports_read','reports_triage','reports_delete','patches_publish']::text[]
    and (not ('reports_triage' = any(permissions) or 'reports_delete' = any(permissions))
      or 'reports_read' = any(permissions))
  ),
  add constraint support_admin_activation_complete check ((activation_hash is null) = (activation_expires is null));
