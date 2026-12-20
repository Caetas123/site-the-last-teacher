alter table public.support_files add column rejected boolean not null default false;
alter table public.support_files add constraint support_files_validation_state
  check (not (ready and rejected));

alter table public.support_reports add column deleted_at timestamptz;
