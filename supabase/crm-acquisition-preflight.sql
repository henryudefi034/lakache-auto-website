-- Read-only production CRM metadata inventory. No customer records, no secrets, no writes.
-- Run ONLY in confirmed existing Lakache Auto CRM project nfjehygfkschbfnhigab.
begin read only;
select current_database() as database_name, current_setting('server_version') as server_version;
select table_name,column_name,data_type,is_nullable from information_schema.columns
where table_schema='public' and table_name in ('crm_admins','crm_buyers','crm_inquiries','crm_activities','crm_acquisition_requests','crm_acquisition_candidates','crm_acquisition_shares','crm_acquisition_feedback')
order by table_name,ordinal_position;
select c.relname as table_name,c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname like 'crm\_%' escape '\' and c.relkind in ('r','p') order by 1;
select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename like 'crm\_%' escape '\' order by tablename,policyname;
select conrelid::regclass::text as table_name,conname,pg_get_constraintdef(oid) as definition from pg_constraint where conrelid in (select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('crm_admins','crm_buyers','crm_inquiries','crm_activities')) order by 1,2;
rollback;
