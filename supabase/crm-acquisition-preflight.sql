-- Read-only metadata inventory, no customer rows, credentials or writes.
-- Run ONLY in confirmed existing Lakache Auto CRM project nfjehygfkschbfnhigab.
-- Returns one JSON result to simplify SQL Editor export.
select jsonb_build_object(
 'server_version',current_setting('server_version'),
 'columns',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.ordinal_position),'[]'::jsonb) from
   (select table_name,column_name,data_type,is_nullable,ordinal_position
    from information_schema.columns where table_schema='public' and table_name in ('crm_admins','crm_buyers','crm_inquiries','crm_activities','crm_acquisition_requests','crm_acquisition_candidates','crm_acquisition_shares','crm_acquisition_feedback','crm_acquisition_gateway_quota')) x),
 'rls',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name),'[]'::jsonb) from
   (select c.relname as table_name,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as force_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and left(c.relname,4)='crm_' and c.relkind in ('r','p')) x),
 'policies',(select coalesce(jsonb_agg(to_jsonb(x) order by x.tablename,x.policyname),'[]'::jsonb) from
   (select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and left(tablename,4)='crm_') x),
 'constraints',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.conname),'[]'::jsonb) from
   (select conrelid::regclass::text as table_name,conname,pg_get_constraintdef(oid) as definition from pg_constraint where conrelid in (select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('crm_admins','crm_buyers','crm_inquiries','crm_activities'))) x),
 'effective_table_grants',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.role_name),'[]'::jsonb) from
   (select c.relname as table_name,r.rolname as role_name,
      has_table_privilege(r.oid,c.oid,'SELECT') as can_select,
      has_table_privilege(r.oid,c.oid,'INSERT') as can_insert,
      has_table_privilege(r.oid,c.oid,'UPDATE') as can_update,
      has_table_privilege(r.oid,c.oid,'DELETE') as can_delete,
      has_any_column_privilege(r.oid,c.oid,'SELECT') as can_select_any_column,
      has_any_column_privilege(r.oid,c.oid,'INSERT') as can_insert_any_column,
      has_any_column_privilege(r.oid,c.oid,'UPDATE') as can_update_any_column
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    cross join pg_roles r where n.nspname='public' and left(c.relname,4)='crm_' and c.relkind in ('r','p')
    and r.rolname in ('anon','authenticated','service_role')) x),
 'column_default_presence',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.column_name),'[]'::jsonb) from
   (select table_name,column_name,column_default is not null as has_default,is_identity,is_generated
    from information_schema.columns where table_schema='public' and table_name in ('crm_admins','crm_buyers','crm_inquiries','crm_activities')) x),
 'trigger_inventory',(select coalesce(jsonb_agg(to_jsonb(x) order by x.table_name,x.trigger_name),'[]'::jsonb) from
   (select c.relname as table_name,t.tgname as trigger_name,t.tgenabled as enabled_mode,p.proname as function_name
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    join pg_proc p on p.oid=t.tgfoid where n.nspname='public' and left(c.relname,4)='crm_' and not t.tgisinternal) x),
 'pilot_function_permissions',(select coalesce(jsonb_agg(to_jsonb(x) order by x.function_name,x.argument_types,x.role_name),'[]'::jsonb) from
   (select p.proname as function_name,pg_get_function_identity_arguments(p.oid) as argument_types,r.rolname as role_name,
      has_function_privilege(r.oid,p.oid,'EXECUTE') as can_execute,p.prosecdef as security_definer
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join pg_roles r
    where n.nspname='public' and left(p.proname,16)='crm_acquisition_' and r.rolname in ('anon','authenticated','service_role')) x),
 'existing_pilot_functions',(select coalesce(jsonb_agg(p.proname order by p.proname),'[]'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and left(p.proname,16)='crm_acquisition_')
) as crm_schema_inventory;
