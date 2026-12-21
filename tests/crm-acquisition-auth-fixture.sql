-- TEST FIXTURE ONLY: execute on disposable PostgreSQL with DB crm_acquisition_test.
-- Emulates Supabase roles and JWT helpers, not actual Supabase Auth or PostgREST.
\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'crm_acquisition_test' then raise exception 'Wrong database: test only'; end if;
  if exists (select 1 from information_schema.tables where table_schema='public') then raise exception 'Expected fresh database'; end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $uid$
  select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$uid$;
create function auth.jwt() returns jsonb language sql stable as $jwt$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $jwt$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
