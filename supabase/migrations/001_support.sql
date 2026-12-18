create table if not exists public.support_reports (
  id uuid primary key,
  kind text not null check (kind in ('bug','suggestion','diagnostic')),
  component text not null check (component in ('game','launcher','site')),
  locale text not null check (locale in ('pt-br','en')),
  status text not null default 'new' check (status in ('new','in_progress','resolved','closed')),
  payload text not null,
  proof_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_reports_status on public.support_reports(status,created_at desc);

create table if not exists public.support_files (
  id uuid primary key,
  report_id uuid not null references public.support_reports(id) on delete cascade,
  object_key text not null unique,
  media_type text not null,
  size_bytes integer not null check(size_bytes between 1 and 25000000),
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists support_files_report on public.support_files(report_id);

create table if not exists public.support_rate (
  bucket text not null,
  window_start bigint not null,
  hits integer not null default 1,
  primary key(bucket,window_start)
);

create table if not exists public.support_admins (
  user_id uuid primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.support_audit (
  id bigint generated always as identity primary key,
  actor uuid not null,
  action text not null,
  target text not null,
  happened_at timestamptz not null default now()
);

create table if not exists public.site_patches (
  version text primary key,
  pt text[] not null,
  en text[] not null,
  published_at timestamptz not null default now()
);
insert into public.site_patches(version,pt,en) values
('1.0.0', array['Site oficial no ar com trailer, download e histórico de versões.','A equipe já pode receber e acompanhar relatos e sugestões.'],
          array['Official site launches with the trailer, download and release history.','The team can now receive and track reports and suggestions.'])
on conflict(version) do nothing;

alter table public.support_reports enable row level security;
alter table public.support_files enable row level security;
alter table public.support_rate enable row level security;
alter table public.support_admins enable row level security;
alter table public.support_audit enable row level security;
alter table public.site_patches enable row level security;
do $$
begin
  if exists(select 1 from pg_roles where rolname='anon') then
    revoke all on public.support_reports,public.support_files,public.support_rate,public.support_admins,public.support_audit,public.site_patches from anon,authenticated;
  end if;
end $$;
