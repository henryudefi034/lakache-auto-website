-- Historical production-only migration applied 2026-12-27 to existing Lakache Auto CRM.
-- NOT for automated replay, staging, CMS, or new databases. No customer data writes.
set local lock_timeout = '5s';
do $guard$
begin
  if (select count(*) from public.crm_admins) <> 1
     or (select count(*) from public.crm_admins a where exists
        (select 1 from auth.mfa_factors f where f.user_id=a.user_id and f.factor_type='totp' and f.status='verified')) <> 1
     or not exists (select 1 from auth.sessions s join public.crm_admins a on a.user_id=s.user_id where s.aal='aal2')
  then raise exception 'CRM_MFA_OWNER_ENROLLMENT_GATE_FAILED'; end if;
end $guard$;
create policy "crm core requires aal2 buyers" on public.crm_buyers as restrictive for all to authenticated using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy "crm core requires aal2 inquiries" on public.crm_inquiries as restrictive for all to authenticated using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy "crm core requires aal2 activities" on public.crm_activities as restrictive for all to authenticated using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
do $test$
declare owner_id uuid; outsider_id uuid:=gen_random_uuid(); baseline bigint[]; actual bigint[];
begin
  select user_id into strict owner_id from public.crm_admins;
  baseline:=array[(select count(*) from public.crm_buyers),(select count(*) from public.crm_inquiries),(select count(*) from public.crm_activities)];
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated','aal','aal1')::text,true);
  execute 'set local role authenticated';
  actual:=array[(select count(*) from public.crm_buyers),(select count(*) from public.crm_inquiries),(select count(*) from public.crm_activities)];
  if actual<>array[0::bigint,0::bigint,0::bigint] then raise exception 'CRM_AAL1_READ_BYPASS'; end if;
  if not exists (select 1 from public.crm_admins where user_id=owner_id) then raise exception 'CRM_MEMBERSHIP_LOOKUP_FAILED'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated','aal','aal2')::text,true);
  actual:=array[(select count(*) from public.crm_buyers),(select count(*) from public.crm_inquiries),(select count(*) from public.crm_activities)];
  if actual<>baseline then raise exception 'CRM_AAL2_OWNER_ACCESS_FAILED'; end if;
  perform set_config('request.jwt.claim.sub',outsider_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider_id,'role','authenticated','aal','aal2')::text,true);
  actual:=array[(select count(*) from public.crm_buyers),(select count(*) from public.crm_inquiries),(select count(*) from public.crm_activities)];
  if actual<>array[0::bigint,0::bigint,0::bigint] then raise exception 'CRM_NONMEMBER_ACCESS_FAILED'; end if;
  execute 'reset role';
  if has_table_privilege('anon','public.crm_buyers','select') or has_table_privilege('anon','public.crm_inquiries','select') or has_table_privilege('anon','public.crm_activities','select') then raise exception 'CRM_ANON_GRANT_FAILED'; end if;
  execute 'set local role service_role';
  actual:=array[(select count(*) from public.crm_buyers),(select count(*) from public.crm_inquiries),(select count(*) from public.crm_activities)];
  if actual<>baseline then raise exception 'CRM_SERVICE_ROLE_ACCESS_FAILED'; end if;
  execute 'reset role';
end $test$;