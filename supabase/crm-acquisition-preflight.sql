-- Read-only metadata inventory, no customer rows, credentials or writes.
-- Run ONLY in confirmed existing Lakache Auto CRM project nfjehygfkschbfnhigab.
-- Returns one JSON result to simplify SQL Editor export.
select jsonb_build_object(
 'server_version',current_setting('server_version'),
 'columns',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.ordinal_position),'[]'::jsonb) from
   (select table_name,column_name,data_type,is_nullable,ordinal_position
    from information_schema.columns where table_schema='public' and table_name in ('crm_admins','crm_buyers','crm_inquiries','crm_activities','crm_acquisition_requests','crm_acquisition_candidates','crm_acquisition_shares','crm_acquisition_feedback')) x),
 'rls',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name),'[]'::jsonb) from
   (select c.relname as table_name,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as force_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and left(c.relname,4)='crm_' and c.relkind in ('r','p')) x),
 'policies',(select coalesce(jsonb_agg(to_jsonb(x) order by x.tablename,x.policyname),'[]'::jsonb) from
   (select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and left(tablename,4)='crm_') x),
 'constraints',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.conname),'[]'::jsonb) from
   (select conrelid::regclass::text as table_name,conname,pg_get_constraintdef(oid) as definition from pg_constraint where conrelid in (select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('crm_admins','crm_buyers','crm_inquiries','crm_activities'))) x),
 'existing_pilot_functions',(select coalesce(jsonb_agg(p.proname order by p.proname),'[]'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and left(p.proname,16)='crm_acquisition_')
) as crm_schema_inventory;
