-- TEST ONLY. Synthetic records, disposable DB, real SQL roles. No production credentials.
\set ON_ERROR_STOP on
begin;
do $$ begin if current_database() <> 'crm_acquisition_test' then raise exception 'Wrong database'; end if; end $$;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into public.crm_admins(user_id) values ('10000000-0000-4000-8000-000000000001');
insert into public.crm_buyers(id,full_name) values ('20000000-0000-4000-8000-000000000001','Synthetic A'),('20000000-0000-4000-8000-000000000002','Synthetic B');
insert into public.crm_inquiries(id,buyer_id) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002');
-- Confirm live stage vocabulary and notification columns are preserved.
do $$ begin
  begin
    update public.crm_inquiries set status='quoted' where id='30000000-0000-4000-8000-000000000001';
    raise exception 'Unexpected quoted status accepted';
  exception when check_violation then null; end;
  if exists(select 1 from public.crm_inquiries where sales_email_status<>'not_attempted' or buyer_email_status<>'not_attempted') then
    raise exception 'Unexpected notification status';
  end if;
end $$;
-- Assert under real roles, with JWT claims simulated via production-shaped auth helpers.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
do $$ begin
  if public.crm_acquisition_staff() then raise exception 'AAL1 staff allowed'; end if;
  begin insert into public.crm_acquisition_requests(inquiry_id) values ('30000000-0000-4000-8000-000000000001'); raise exception 'AAL1 write allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$ begin
  if public.crm_acquisition_staff() then raise exception 'Non-member staff allowed'; end if;
  begin perform public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000001'::uuid],repeat('a',64)); raise exception 'Non-member release allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$ begin if not public.crm_acquisition_staff() then raise exception 'AAL2 member denied'; end if; end $$;
insert into public.crm_acquisition_requests(inquiry_id,preferred_make,preferred_model,year_from,year_to,consultation) values
 ('30000000-0000-4000-8000-000000000001','Toyota','Highlander',2024,2027,'PRIVATE CONSULTATION'),
 ('30000000-0000-4000-8000-000000000002','Toyota','Highlander',2024,2027,'PRIVATE CONSULTATION');
insert into public.crm_acquisition_candidates(id,inquiry_id,vehicle,source,listing_url,title_status,condition_summary,private_note,confidential_cost,referral_compensation,acquisition_estimate,service_fee,shipping_estimate) values
 ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Synthetic SUV A','IAA','https://example.invalid/private','Unknown','Pending inspection','PRIVATE NOTE',999,99,20000,500,1500),
 ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','Synthetic SUV B','Dealership','https://example.invalid/private','Unknown','Pending inspection','PRIVATE NOTE',999,99,21000,500,1500),
 ('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000002','Synthetic SUV C','Copart','https://example.invalid/private','Unknown','Pending inspection','PRIVATE NOTE',999,99,22000,500,1500);
select public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000001'::uuid,'40000000-0000-4000-8000-000000000002'::uuid],repeat('a',64)) as first_share \gset
update public.crm_acquisition_candidates set acquisition_estimate=30000 where id='40000000-0000-4000-8000-000000000001';
do $$ begin
  begin perform public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000003'::uuid],repeat('b',64)); raise exception 'Foreign candidate allowed'; exception when raise_exception then if sqlerrm <> 'Invalid candidates' then raise; end if; end;
  begin perform token_hash from public.crm_acquisition_shares; raise exception 'Staff raw token digest exposed'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
select set_config('request.jwt.claims','{}',true);
do $$ declare p jsonb; i int; begin
  begin perform 1 from public.crm_acquisition_candidates; raise exception 'Anonymous table access allowed'; exception when insufficient_privilege then null; end;
  begin perform public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000001'::uuid],repeat('b',64)); raise exception 'Anonymous release allowed'; exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.crm_acquisition_review(text)','EXECUTE') or has_function_privilege('authenticated','public.crm_acquisition_review(text)','EXECUTE') or has_function_privilege('anon','public.crm_acquisition_respond(text,uuid,text,text)','EXECUTE') or has_function_privilege('authenticated','public.crm_acquisition_respond(text,uuid,text,text)','EXECUTE') or has_function_privilege('anon','public.crm_acquisition_gateway(text,text,uuid,text,text)','EXECUTE') or has_function_privilege('authenticated','public.crm_acquisition_gateway(text,text,uuid,text,text)','EXECUTE') then raise exception 'Direct gateway bypass'; end if;
end $$;
reset role;
-- Privileged helper semantics, not reachable from browser roles.
do $$ declare p jsonb; i int; begin
  if public.crm_acquisition_review('invalid') is not null or public.crm_acquisition_review(repeat('z',64)) is not null or public.crm_acquisition_review(repeat('f',64)) is not null then raise exception 'Invalid token allowed'; end if;
  p:=public.crm_acquisition_review(repeat('a',64));
  if p is null or jsonb_array_length(p->'candidates')<>2 then raise exception 'Expected two candidates'; end if;
  if p::text ~ 'PRIVATE|example.invalid|private_note|confidential_cost|referral_compensation|listing_url|buyer_id|consultation|Synthetic A|Synthetic B' then raise exception 'Private field leaked'; end if;
  if not exists(select 1 from jsonb_array_elements(p->'candidates') c where c->>'id'='40000000-0000-4000-8000-000000000001' and (c->>'acquisition_estimate')::numeric=20000) then raise exception 'Snapshot mutated'; end if;
  if public.crm_acquisition_respond(repeat('a',64),'40000000-0000-4000-8000-000000000003','interested','') then raise exception 'Foreign feedback allowed'; end if;
  if public.crm_acquisition_respond(repeat('a',64),'40000000-0000-4000-8000-000000000001','accepted','') then raise exception 'Binding response allowed'; end if;
  if public.crm_acquisition_respond(repeat('a',64),'40000000-0000-4000-8000-000000000001','interested',repeat('x',1001)) then raise exception 'Oversized message allowed'; end if;
  for i in 1..40 loop
    if not public.crm_acquisition_respond(repeat('a',64),'40000000-0000-4000-8000-000000000001','interested','Synthetic feedback') then raise exception 'Valid feedback blocked'; end if;
  end loop;
  if public.crm_acquisition_respond(repeat('a',64),'40000000-0000-4000-8000-000000000001','interested','') then raise exception 'Feedback cap bypassed'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$ begin if (select count(*) from public.crm_acquisition_feedback)<>40 then raise exception 'Staff feedback count incorrect'; end if; end $$;
select public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000001'::uuid],repeat('b',64)) as second_share \gset
reset role;
do $$ begin if public.crm_acquisition_review(repeat('a',64)) is not null or public.crm_acquisition_review(repeat('b',64)) is null then raise exception 'Superseded link check failed'; end if; end $$;
reset role;
update public.crm_acquisition_shares set expires_at=now()-interval '1 second' where id=:'second_share';
reset role;
do $$ begin if public.crm_acquisition_review(repeat('b',64)) is not null then raise exception 'Expired link visible'; end if; end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000001'::uuid],repeat('c',64)) as third_share \gset
select public.crm_acquisition_revoke(:'third_share');
reset role;
do $$ begin if public.crm_acquisition_review(repeat('c',64)) is not null then raise exception 'Revoked link visible'; end if; end $$;
reset role;
-- Separate quota check; use a fresh link and test as service role.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select public.crm_acquisition_share('30000000-0000-4000-8000-000000000001',array['40000000-0000-4000-8000-000000000001'::uuid],repeat('d',64));
set local role service_role;
do $$ declare r jsonb; i int; begin
 if extract(second from clock_timestamp())>55 then perform pg_sleep(6); end if;
 if has_function_privilege('service_role','public.crm_acquisition_review(text)','EXECUTE') then raise exception 'Direct service-role review exposed'; end if;
 r:=public.crm_acquisition_gateway('review',repeat('d',64));
 if r->>'status'<>'200' or jsonb_array_length(r->'data'->'candidates')<>1 then raise exception 'Gateway read failed'; end if;
 r:=public.crm_acquisition_gateway('respond',repeat('d',64),'40000000-0000-4000-8000-000000000001','interested','Synthetic gateway feedback');
 if r->>'status'<>'200' then raise exception 'Gateway feedback failed'; end if;
 for i in 1..8 loop
  if public.crm_acquisition_gateway('review',repeat('d',64))->>'status'<>'200' then raise exception 'Premature link limit'; end if;
 end loop;
 if public.crm_acquisition_gateway('review',repeat('d',64))->>'status'<>'429' then raise exception 'Link limit bypassed'; end if;
 for i in 1..49 loop
  if public.crm_acquisition_gateway('review',repeat('f',64))->>'status'<>'404' then raise exception 'Premature global limit'; end if;
 end loop;
 if public.crm_acquisition_gateway('review',repeat('f',64))->>'status'<>'429' then raise exception 'Global limit bypassed'; end if;
end $$;
reset role;
do $$ begin if has_table_privilege('anon','public.crm_acquisition_quote_drafts','SELECT') or has_table_privilege('authenticated','public.crm_acquisition_quote_drafts','DELETE') then raise exception 'Unexpected quote privileges';end if;end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$ declare q public.crm_acquisition_quote_drafts%rowtype; begin
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,clearing_usd,other_usd)
 select inquiry_id,id,vehicle,vin,4500.25,500,250,1000,1200,null,0 from public.crm_acquisition_candidates limit 1 returning * into q;
 if q.id is null or q.subtotal_usd<>7450.25 or q.total_usd is not null then raise exception 'incomplete estimate assertion failed'; end if;
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,clearing_usd,other_usd)
 select inquiry_id,id,vehicle,vin,4500.25,500,250,1000,1200,800,0 from public.crm_acquisition_candidates limit 1 returning * into q;
 if q.total_usd<>8250.25 then raise exception 'complete estimate assertion failed';end if;
 begin update public.crm_acquisition_quote_drafts set purchase_usd=1 where id=q.id; raise exception 'update unexpectedly succeeded'; exception when insufficient_privilege then null; end;
 begin insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin) values(q.inquiry_id,q.candidate_id,'wrong vehicle',q.vin);raise exception 'forged snapshot unexpectedly succeeded';exception when insufficient_privilege then null;end;
end $$;
do $$ declare q public.crm_acquisition_quote_drafts%rowtype; begin
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,clearing_usd,other_usd)
 select inquiry_id,id,vehicle,vin,4500.25,500,250,1000,1200,null,0 from public.crm_acquisition_candidates limit 1 returning * into q;
 if q.id is null or q.lakache_known_subtotal_usd<>7450.25 or q.lakache_total_usd is distinct from 7450.25 or q.customer_planning_total_usd is not null then raise exception 'unknown clearing assertion failed';end if;
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,clearing_usd,other_usd)
 select inquiry_id,id,vehicle,vin,4500.25,500,250,1000,1200,800,0 from public.crm_acquisition_candidates limit 1 returning * into q;
 if q.lakache_total_usd is distinct from 7450.25 or q.customer_planning_total_usd is distinct from 8250.25 then raise exception 'separate charges assertion failed';end if;
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,clearing_usd,other_usd)
 select inquiry_id,id,vehicle,vin,4500.25,500,250,1000,null,800,0 from public.crm_acquisition_candidates limit 1 returning * into q;
 if q.lakache_total_usd is not null or q.customer_planning_total_usd is not null then raise exception 'missing included cost assertion failed';end if;
end $$;


-- Staff-only numbered quote preparation from immutable saved estimate.
do $$ declare d public.crm_acquisition_quote_drafts%rowtype; q public.crm_acquisition_numbered_quotes%rowtype; bad_id uuid; begin
 select * into d from public.crm_acquisition_quote_drafts where lakache_total_usd=7450.25 and clearing_usd=800 limit 1;
 insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(d.id) returning * into q;
 if q.id is null or q.source_estimate_id<>d.id or q.lakache_total_usd<>7450.25 or q.validity_hours<>48 or q.quote_number !~ '^LAQ-[0-9]{4}-[A-F0-9]{16}$' or q.buyer_id is null then raise exception 'Numbered snapshot incorrect';end if;
 if exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id) then raise exception 'Preparation silently issued quote';end if;
 if to_jsonb(q) ?| array['clearing_usd','assumptions','confidential_cost','referral_compensation','budget_ngn','fx_source'] then raise exception 'Unexpected private planning fields';end if;
 begin insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(d.id);raise exception 'Duplicate preparation';exception when unique_violation then null;end;
 begin insert into public.crm_acquisition_numbered_quotes(source_estimate_id,quote_number) values(d.id,'FORGED');raise exception 'Forged quote number';exception when insufficient_privilege then null;end;
 begin update public.crm_acquisition_numbered_quotes set service_usd=1 where id=q.id;raise exception 'Snapshot changed';exception when insufficient_privilege then null;end;
 begin delete from public.crm_acquisition_numbered_quotes where id=q.id;raise exception 'Snapshot deleted';exception when insufficient_privilege then null;end;
 begin insert into public.crm_acquisition_quote_issuances(quote_id,issued_at,expires_at,issued_by,terms_version) values(q.id,now(),now()+interval '48 hours',auth.uid(),'UNAPPROVED');raise exception 'Staff issuance allowed';exception when insufficient_privilege then null;end;
 select id into bad_id from public.crm_acquisition_quote_drafts where lakache_total_usd is null limit 1;
 begin insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(bad_id);raise exception 'Incomplete source accepted';exception when invalid_parameter_value then null;end;
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,other_usd)
 select inquiry_id,id,vehicle,vin,10000,0,0,1000,1200,0 from public.crm_acquisition_candidates limit 1 returning id into bad_id;
 begin insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(bad_id);raise exception 'Unapproved exact-boundary fee accepted';exception when invalid_parameter_value then null;end;
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,other_usd)
 select inquiry_id,id,vehicle,vin,10000,0,0,1500,1200,0 from public.crm_acquisition_candidates limit 1 returning id into bad_id;
 insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(bad_id) returning * into q;
 if q.lakache_total_usd<>12700 or q.service_usd<>1500 then raise exception 'Approved exact-boundary fee rejected';end if;
end $$;

-- Scope-bound invoker reservation: fresh snapshot, idempotent retry, no issuance.
do $$ declare d public.crm_acquisition_quote_drafts%rowtype; q public.crm_acquisition_numbered_quotes%rowtype; b uuid; n text; begin
 insert into public.crm_acquisition_quote_drafts(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,other_usd)
 select inquiry_id,id,vehicle,vin,12000,100,200,1500,1300,0 from public.crm_acquisition_candidates limit 1 returning * into d;
 select buyer_id into b from public.crm_inquiries where id=d.inquiry_id;
 begin perform public.crm_acquisition_prepare_quote(d.id,d.inquiry_id,gen_random_uuid(),d.candidate_id);raise exception 'Wrong buyer accepted';exception when invalid_parameter_value then null;end;
 begin perform public.crm_acquisition_prepare_quote(d.id,d.inquiry_id,b,gen_random_uuid());raise exception 'Wrong candidate accepted';exception when invalid_parameter_value then null;end;
 if exists(select 1 from public.crm_acquisition_numbered_quotes where source_estimate_id=d.id) then raise exception 'Invalid attempt prepared quote';end if;
 n:=public.crm_acquisition_prepare_quote(d.id,d.inquiry_id,b,d.candidate_id);
 select * into q from public.crm_acquisition_numbered_quotes where source_estimate_id=d.id;
 if n is null or n<>q.quote_number or q.buyer_id<>b or q.lakache_total_usd<>15100 then raise exception 'RPC snapshot mismatch';end if;
 if public.crm_acquisition_prepare_quote(d.id,d.inquiry_id,b,d.candidate_id)<>n then raise exception 'Retry changed the number';end if;
 if exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id) then raise exception 'RPC issued quote';end if;
end $$;
-- A reviewed vehicle presentation is staff-only, exact, and append-only.
do $$ declare q public.crm_acquisition_numbered_quotes%rowtype; original jsonb; saved public.crm_acquisition_customer_quote_snapshots%rowtype; begin
 select * into q from public.crm_acquisition_numbered_quotes limit 1;
 select jsonb_build_object('photos',photos,'mileage',mileage,'mileage_unit',mileage_unit,'title_status',title_status,'condition_summary',condition_summary,'purchase_method',case purchase_method when 'Auction' then 'auction_bid' when 'Direct purchase' then 'buy_now' when 'Buy Now' then 'buy_now' else 'unknown' end,'vehicle_features',vehicle_features)
 into original from public.crm_acquisition_candidates where id=q.candidate_id;
 begin insert into public.crm_acquisition_customer_quote_snapshots(quote_id,vehicle_details) values(q.id,original||'{"private_note":"not allowed"}');raise exception 'Unreviewed data accepted';exception when invalid_parameter_value then null;end;
 insert into public.crm_acquisition_customer_quote_snapshots(quote_id,vehicle_details) values(q.id,original) returning * into saved;
 if saved.vehicle_details<>original or saved.reviewed_by<>auth.uid() then raise exception 'Snapshot mismatch';end if;
 begin insert into public.crm_acquisition_customer_quote_snapshots(quote_id,vehicle_details) values(q.id,original);raise exception 'Duplicate snapshot accepted';exception when unique_violation then null;end;
 update public.crm_acquisition_candidates set condition_summary='Edited after review' where id=q.candidate_id;
 if (select vehicle_details from public.crm_acquisition_customer_quote_snapshots where quote_id=q.id)<>original then raise exception 'Saved presentation changed';end if;
 begin update public.crm_acquisition_customer_quote_snapshots set vehicle_details='{}' where quote_id=q.id;raise exception 'Snapshot edited';exception when insufficient_privilege then null;end;
 begin delete from public.crm_acquisition_customer_quote_snapshots where quote_id=q.id;raise exception 'Snapshot deleted';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id) then raise exception 'Snapshot issued quote';end if;
end $$;
select count(*) as aal2_visible from public.crm_acquisition_quote_drafts;
select length(set_config('request.jwt.claims',jsonb_set(current_setting('request.jwt.claims')::jsonb,'{aal}','"aal1"')::text,true))>0 as aal1_set;
do $$ begin if exists(select 1 from public.crm_acquisition_quote_drafts) then raise exception 'AAL1 access';end if;if exists(select 1 from public.crm_acquisition_numbered_quotes) then raise exception 'AAL1 numbered quote access';end if;begin insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(gen_random_uuid());raise exception 'AAL1 numbered preparation allowed';exception when insufficient_privilege then null;end;end $$;
do $$ begin begin perform public.crm_acquisition_prepare_quote(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid());raise exception 'AAL1 reservation allowed';exception when insufficient_privilege then null;end;end $$;
do $$ begin if exists(select 1 from public.crm_acquisition_customer_quote_snapshots) then raise exception 'AAL1 presentation access';end if;begin insert into public.crm_acquisition_customer_quote_snapshots(quote_id,vehicle_details) values(gen_random_uuid(),'{}');raise exception 'AAL1 presentation write';exception when insufficient_privilege then null;end;end $$;
select count(*) as aal1_visible from public.crm_acquisition_quote_drafts;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal2","role":"authenticated"}',true);
do $$ begin if exists(select 1 from public.crm_acquisition_quote_drafts) then raise exception 'nonmember access';end if;if exists(select 1 from public.crm_acquisition_numbered_quotes) then raise exception 'nonmember numbered quote access';end if;begin insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(gen_random_uuid());raise exception 'Nonmember numbered preparation allowed';exception when insufficient_privilege then null;end;end $$;
do $$ begin begin perform public.crm_acquisition_prepare_quote(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid());raise exception 'Nonmember reservation allowed';exception when insufficient_privilege then null;end;end $$;
do $$ begin if exists(select 1 from public.crm_acquisition_customer_quote_snapshots) then raise exception 'Nonmember presentation access';end if;end $$;
select count(*) as nonmember_visible from public.crm_acquisition_quote_drafts;

reset role;
-- Privileged fixture only: demonstrate expiry constraint, not an issuing API.
do $$ declare q public.crm_acquisition_numbered_quotes%rowtype; start_at timestamptz:=now(); begin
 if has_table_privilege('anon','public.crm_acquisition_numbered_quotes','SELECT') or has_table_privilege('service_role','public.crm_acquisition_quote_issuances','INSERT') then raise exception 'Unexpected quote access';end if;
 select * into q from public.crm_acquisition_numbered_quotes limit 1;
 begin insert into public.crm_acquisition_quote_issuances values(q.id,start_at,start_at+interval '49 hours',q.prepared_by,'SYNTHETIC-ONLY');raise exception 'Incorrect expiry accepted';exception when check_violation then null;end;
 insert into public.crm_acquisition_quote_issuances values(q.id,start_at,start_at+interval '48 hours',q.prepared_by,'SYNTHETIC-ONLY');
 if not exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id and expires_at-issued_at=interval '48 hours') then raise exception 'Expiry fixture failed';end if;
end $$;

-- Payment and cancellation intake tests: disposable fixture only, no real transaction.
-- Reserve synthetic agreement evidence with privileged fixture solely to exercise report binding.
do $$ declare j public.crm_acquisition_quote_issuances%rowtype; begin
 select * into j from public.crm_acquisition_quote_issuances limit 1;
 insert into public.crm_acquisition_agreement_evidence(quote_id,accepted_at,signed_at,agreement_version,document_sha256,private_document_ref,recorded_by)
 values(j.quote_id,j.issued_at,j.issued_at,'SYNTHETIC-ONLY',repeat('a',64),'QA-only',j.issued_by);
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$ declare q public.crm_acquisition_numbered_quotes%rowtype; a public.crm_acquisition_agreement_evidence%rowtype; p public.crm_acquisition_payment_reports%rowtype; c public.crm_acquisition_cancellation_requests%rowtype; begin
 select * into a from public.crm_acquisition_agreement_evidence limit 1;
 select * into q from public.crm_acquisition_numbered_quotes where id=a.quote_id;
 insert into public.crm_acquisition_payment_reports(inquiry_id,stage,amount_usd,internal_reference) values(q.inquiry_id,'sourcing',250,'QA-SOURCING-1') returning * into p;
 if p.buyer_id<>q.buyer_id or p.reported_by<>auth.uid() or p.agreement_id is not null then raise exception 'Payment report binding incorrect';end if;
 if exists(select 1 from public.crm_acquisition_payment_reconciliations where payment_report_id=p.id) then raise exception 'Report automatically verified';end if;
 begin insert into public.crm_acquisition_payment_reports(inquiry_id,stage,amount_usd,internal_reference) values(q.inquiry_id,'sourcing',250,'QA-SOURCING-1');raise exception 'Duplicate payment reference accepted';exception when unique_violation then null;end;
 begin insert into public.crm_acquisition_payment_reports(inquiry_id,stage,amount_usd,internal_reference,buyer_id) values(q.inquiry_id,'sourcing',250,'QA-FORGE-1',gen_random_uuid());raise exception 'Forged buyer accepted';exception when insufficient_privilege then null;end;
 begin insert into public.crm_acquisition_payment_reports(inquiry_id,stage,amount_usd,internal_reference) values(q.inquiry_id,'acquisition',10000,'QA-NO-AGREEMENT');raise exception 'Acquisition without evidence accepted';exception when invalid_parameter_value then null;end;
 begin insert into public.crm_acquisition_payment_reports(inquiry_id,stage,amount_usd,internal_reference) values(q.inquiry_id,'clearing',500,'QA-EXCLUDED-1');raise exception 'Clearing payment accepted';exception when invalid_parameter_value or check_violation then null;end;
 insert into public.crm_acquisition_payment_reports(inquiry_id,agreement_id,stage,amount_usd,internal_reference) values(q.inquiry_id,a.id,'acquisition',10000,'QA-ACQUISITION-1') returning * into p;
 if p.agreement_id<>a.id or p.buyer_id<>q.buyer_id then raise exception 'Acquisition report binding incorrect';end if;
 begin update public.crm_acquisition_payment_reports set amount_usd=1 where id=p.id;raise exception 'Payment report edited';exception when insufficient_privilege then null;end;
 begin delete from public.crm_acquisition_payment_reports where id=p.id;raise exception 'Payment report deleted';exception when insufficient_privilege then null;end;
 begin insert into public.crm_acquisition_payment_reconciliations(payment_report_id,decision,verified_usd,evidence_reference,reviewed_by) values(p.id,'verified',10000,'QA-ONLY',auth.uid());raise exception 'Staff verified own report';exception when insufficient_privilege then null;end;
 begin insert into public.crm_acquisition_agreement_evidence(quote_id,accepted_at,signed_at,agreement_version,document_sha256,private_document_ref,recorded_by) values(q.id,now(),now(),'FAKE',repeat('b',64),'FAKE',auth.uid());raise exception 'Staff fabricated agreement';exception when insufficient_privilege then null;end;
 insert into public.crm_acquisition_cancellation_requests(inquiry_id,quote_id,request_reference,initiated_by,reason) values(q.inquiry_id,q.id,'QA-CANCEL-1','customer','Synthetic request') returning * into c;
 if c.buyer_id<>q.buyer_id or c.reported_by<>auth.uid() then raise exception 'Cancellation binding incorrect';end if;
 begin insert into public.crm_acquisition_cancellation_requests(inquiry_id,quote_id,request_reference,initiated_by,reason) values(q.inquiry_id,gen_random_uuid(),'QA-CANCEL-FOREIGN','customer','Synthetic');raise exception 'Foreign quote accepted';exception when invalid_parameter_value then null;end;
 begin insert into public.crm_acquisition_refund_assessments(cancellation_request_id,verified_unrefunded_usd,earned_service_usd,allowable_third_party_usd,evidence_reference,assessed_by) values(c.id,10000,250,100,'QA-only',auth.uid());raise exception 'Staff bypassed refund review';exception when insufficient_privilege then null;end;
 begin update public.crm_acquisition_cancellation_requests set reason='edited' where id=c.id;raise exception 'Cancellation request edited';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
do $$ begin if exists(select 1 from public.crm_acquisition_payment_reports) or exists(select 1 from public.crm_acquisition_cancellation_requests) or exists(select 1 from public.crm_acquisition_agreement_evidence) then raise exception 'AAL1 financial record access';end if;end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$ begin if exists(select 1 from public.crm_acquisition_payment_reports) or exists(select 1 from public.crm_acquisition_cancellation_requests) then raise exception 'Nonmember financial record access';end if;end $$;
reset role;
do $$ declare c public.crm_acquisition_cancellation_requests%rowtype; a public.crm_acquisition_refund_assessments%rowtype; begin
 if has_table_privilege('anon','public.crm_acquisition_payment_reports','SELECT') or has_table_privilege('service_role','public.crm_acquisition_refund_assessments','INSERT') or has_table_privilege('service_role','public.crm_acquisition_payment_reconciliations','INSERT') then raise exception 'Unexpected external write/read grant';end if;
 select * into c from public.crm_acquisition_cancellation_requests limit 1;
 begin insert into public.crm_acquisition_refund_assessments(cancellation_request_id,verified_unrefunded_usd,earned_service_usd,allowable_third_party_usd,evidence_reference,assessed_by) values(c.id,100,100,50,'QA-only',c.reported_by);raise exception 'Excessive deductions accepted';exception when check_violation then null;end;
 insert into public.crm_acquisition_refund_assessments(cancellation_request_id,verified_unrefunded_usd,earned_service_usd,allowable_third_party_usd,evidence_reference,assessed_by) values(c.id,12350,250,100,'QA-only',c.reported_by) returning * into a;
 if a.proposed_refund_usd<>12000 then raise exception 'Refund calculation incorrect';end if;
end $$;

rollback;
\echo 'CRM acquisition database checks passed (synthetic roles and data)'

