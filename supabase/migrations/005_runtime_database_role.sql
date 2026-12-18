do $$
begin
  if not exists (select 1 from pg_roles where rolname='tlt_site_runtime') then
    create role tlt_site_runtime nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
  end if;
end $$;

grant usage on schema public to tlt_site_runtime;
grant select, insert, update, delete on public.support_reports, public.support_files, public.support_rate to tlt_site_runtime;
grant select, insert, update on public.support_admins to tlt_site_runtime;
grant select, insert, delete on public.support_sessions to tlt_site_runtime;
grant select, insert on public.site_patches to tlt_site_runtime;
grant select(happened_at), insert, delete on public.support_audit to tlt_site_runtime;
grant usage on sequence public.support_audit_id_seq to tlt_site_runtime;

create policy site_runtime_reports on public.support_reports to tlt_site_runtime using (true) with check (true);
create policy site_runtime_files on public.support_files to tlt_site_runtime using (true) with check (true);
create policy site_runtime_rate on public.support_rate to tlt_site_runtime using (true) with check (true);
create policy site_runtime_admins on public.support_admins to tlt_site_runtime using (true) with check (true);
create policy site_runtime_sessions on public.support_sessions to tlt_site_runtime using (true) with check (true);
create policy site_runtime_patches on public.site_patches to tlt_site_runtime using (true) with check (true);
create policy site_runtime_audit on public.support_audit to tlt_site_runtime using (true) with check (true);
