-- RELEASE CANDIDATE ONLY; NOT APPLIED. Review in disposable staging before production.
-- Use existing core CRM schema and single enrolled production owner; no QA migration, share, external send or issuance.
begin;
do $check$ begin
 if (select count(*) from public.crm_admins) <> 1
 or (select count(*) from public.crm_admins a where exists(select 1 from auth.mfa_factors f where f.user_id=a.user_id and f.factor_type='totp' and f.status='verified')) <> 1
 or (select count(*) from pg_policies where schemaname='public' and policyname in ('crm core requires aal2 buyers','crm core requires aal2 inquiries','crm core requires aal2 activities') and permissive='RESTRICTIVE') <> 3
 then raise exception 'COMMERCIAL_DRAFT_OWNER_MFA_PREFLIGHT_FAILED'; end if;
 if to_regclass('public.crm_acquisition_requests') is not null then raise exception 'COMMERCIAL_SCHEMA_EXISTS'; end if;
end $check$;
create schema crm_commercial_private;
revoke all on schema crm_commercial_private from public,anon,authenticated,service_role;
create table crm_commercial_private.owner_membership (
 user_id uuid primary key references public.crm_admins(user_id) on delete restrict,
 assigned_at timestamptz not null default now()
);
alter table crm_commercial_private.owner_membership enable row level security;
revoke all on crm_commercial_private.owner_membership from public,anon,authenticated,service_role;
insert into crm_commercial_private.owner_membership(user_id) select user_id from public.crm_admins;
create function crm_commercial_private.is_active_owner() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal'='aal2',false) and coalesce(auth.jwt()->>'is_anonymous','false') <> 'true' and exists (
  select 1 from crm_commercial_private.owner_membership o join public.crm_admins a using(user_id) where o.user_id=auth.uid()
 ) and exists (select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.factor_type='totp' and f.status='verified') and exists (
   select 1 from auth.sessions s where s.user_id=auth.uid() and s.id::text=coalesce(auth.jwt()->>'session_id','')
   and s.aal='aal2' and (s.not_after is null or s.not_after>now())
 );
$$;
revoke all on function crm_commercial_private.is_active_owner() from public,anon,authenticated,service_role;
grant usage on schema crm_commercial_private to authenticated;
grant execute on function crm_commercial_private.is_active_owner() to authenticated;
create function public.crm_acquisition_staff() returns boolean language sql stable security invoker set search_path='' as $$ select crm_commercial_private.is_active_owner(); $$;
revoke all on function public.crm_acquisition_staff() from public,anon,authenticated,service_role;
grant execute on function public.crm_acquisition_staff() to authenticated;
create table public.crm_acquisition_requests (
  inquiry_id uuid primary key references public.crm_inquiries(id) on delete restrict,
  destination_city text not null default '' check(length(destination_city)<=200),
  referral_source text not null default '' check(length(referral_source)<=200),
  consultation text not null default '' check(length(consultation)<=4000),
  preferred_make text not null default '' check(length(preferred_make)<=100),
  preferred_model text not null default '' check(length(preferred_model)<=150),
  year_from integer check(year_from between 1900 and 2100),
  year_to integer check(year_to between 1900 and 2100),
  trim_preference text not null default '' check(length(trim_preference)<=100),
  exterior_color text not null default '' check(length(exterior_color)<=100),
  interior_color text not null default '' check(length(interior_color)<=100),
  max_mileage integer check(max_mileage>=0),
  mileage_unit text not null default 'mi' check(mileage_unit in ('mi','km')),
  seating text not null default '' check(length(seating)<=100),
  fuel_preference text not null default '' check(length(fuel_preference)<=100),
  drivetrain_preference text not null default '' check(length(drivetrain_preference)<=100),
  condition_preference text not null default 'Undecided' check(condition_preference in ('Undecided','New','Used','Either')),
  purchase_preference text not null default 'Either' check(purchase_preference in ('Auction','Direct purchase','Either')),
  requirements text not null default '' check(length(requirements)<=4000),
  budget_note text not null default '' check(length(budget_note)<=500),
  created_at timestamptz not null default now(),
  check(year_from is null or year_to is null or year_from<=year_to)
);
create table public.crm_acquisition_candidates (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.crm_acquisition_requests(inquiry_id) on delete restrict,
  vehicle text not null check(length(btrim(vehicle)) between 1 and 200),
  source text not null check(source in ('IAA','Copart','Dealership','Other approved source')),
  purchase_method text not null default 'Not specified' check(purchase_method in ('Auction','Direct purchase','Buy Now','Not specified')),
  fuel_type text not null default '' check(length(fuel_type)<=100),
  assessment text not null default 'Pending assessment' check(length(assessment)<=200),
  listing_url text not null check(length(listing_url)<=2000 and listing_url ~ '^https://'),
  vin text not null default '' check(vin = '' or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  mileage integer check(mileage>=0),
  mileage_unit text not null default 'mi' check(mileage_unit in ('mi','km')),
  title_status text not null check(length(title_status) between 1 and 200),
  condition_summary text not null check(length(condition_summary) between 1 and 2000),
  acquisition_estimate numeric(12,2) check(acquisition_estimate>=0),
  service_fee numeric(12,2) check(service_fee>=0),
  shipping_estimate numeric(12,2) check(shipping_estimate>=0),
  currency text not null default 'USD' check(currency ~ '^[A-Z]{3}$'),
  customer_note text not null default '' check(length(customer_note)<=2000),
  private_note text not null default '' check(length(private_note)<=4000),
  confidential_cost numeric(12,2) check(confidential_cost>=0),
  referral_compensation numeric(12,2) check(referral_compensation>=0),
  -- Small approved JPEG previews only for the pilot; no external image loads.
  photos jsonb not null default '[]' check(jsonb_typeof(photos)='array' and jsonb_array_length(photos)<=3 and octet_length(photos::text)<=750000),
  created_at timestamptz not null default now(),
  unique(inquiry_id,id)
);
create index on public.crm_acquisition_candidates(inquiry_id);
alter table public.crm_acquisition_requests enable row level security;
alter table public.crm_acquisition_candidates enable row level security;
revoke all on public.crm_acquisition_requests,public.crm_acquisition_candidates from public,anon,authenticated,service_role;
grant select,insert,update on public.crm_acquisition_requests,public.crm_acquisition_candidates to authenticated;
create policy acq_staff_requests on public.crm_acquisition_requests for all to authenticated using ((select public.crm_acquisition_staff())) with check ((select public.crm_acquisition_staff()));
create policy acq_staff_candidates on public.crm_acquisition_candidates for all to authenticated using ((select public.crm_acquisition_staff())) with check ((select public.crm_acquisition_staff()));
-- Additive, staff-only draft estimates. No publication, customer acceptance or payment.
create table public.crm_acquisition_quote_drafts (
 id uuid primary key default gen_random_uuid(),
 inquiry_id uuid not null,
 candidate_id uuid not null,
 vehicle text not null check(length(vehicle) between 1 and 200),
 vin text not null default '' check(vin='' or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
 purchase_usd numeric(12,2) check(purchase_usd between 0 and 9999999999.99),
 auction_usd numeric(12,2) check(auction_usd between 0 and 9999999999.99),
 inland_usd numeric(12,2) check(inland_usd between 0 and 9999999999.99),
 service_usd numeric(12,2) check(service_usd between 0 and 9999999999.99),
 shipping_usd numeric(12,2) check(shipping_usd between 0 and 9999999999.99),
 clearing_usd numeric(12,2) check(clearing_usd between 0 and 9999999999.99),
 other_usd numeric(12,2) check(other_usd between 0 and 9999999999.99),
 subtotal_usd numeric(15,2) generated always as (coalesce(purchase_usd,0)+coalesce(auction_usd,0)+coalesce(inland_usd,0)+coalesce(service_usd,0)+coalesce(shipping_usd,0)+coalesce(clearing_usd,0)+coalesce(other_usd,0)) stored,
 total_usd numeric(15,2) generated always as (purchase_usd+auction_usd+inland_usd+service_usd+shipping_usd+clearing_usd+other_usd) stored,
 ngn_per_usd numeric(12,4) check(ngn_per_usd>0 and ngn_per_usd<=99999999.9999),
 fx_date date,
 fx_source text not null default '' check(length(fx_source)<=200),
 budget_ngn numeric(15,2) check(budget_ngn between 0 and 9999999999999.99),
 assumptions text not null default '' check(length(assumptions)<=2000),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 foreign key(inquiry_id,candidate_id) references public.crm_acquisition_candidates(inquiry_id,id) on delete restrict,
 check ((ngn_per_usd is null and fx_date is null and fx_source='') or (ngn_per_usd is not null and fx_date is not null and length(btrim(fx_source))>0))
);
create index on public.crm_acquisition_quote_drafts(inquiry_id,created_at desc);
alter table public.crm_acquisition_quote_drafts enable row level security;
revoke all on public.crm_acquisition_quote_drafts from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_quote_drafts to authenticated;
grant insert(inquiry_id,candidate_id,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,clearing_usd,other_usd,ngn_per_usd,fx_date,fx_source,budget_ngn,assumptions) on public.crm_acquisition_quote_drafts to authenticated;
create policy quote_draft_staff_read on public.crm_acquisition_quote_drafts for select to authenticated
 using ((select public.crm_acquisition_staff()));
create policy quote_draft_staff_insert on public.crm_acquisition_quote_drafts for insert to authenticated
 with check ((select public.crm_acquisition_staff()) and created_by=(select auth.uid())
 and exists(select 1 from public.crm_acquisition_candidates c join public.crm_inquiries i on i.id=c.inquiry_id
 where c.inquiry_id=crm_acquisition_quote_drafts.inquiry_id and c.id=crm_acquisition_quote_drafts.candidate_id
 and c.vehicle=crm_acquisition_quote_drafts.vehicle and c.vin=crm_acquisition_quote_drafts.vin
 and i.buyer_id is not null and i.status not in ('won','lost','closed')));

-- Destination customs/clearing is customer-arranged and excluded from Lakache Auto charges.
-- Preserve historical all-cost planning columns; add unambiguous service-scope totals.
alter table public.crm_acquisition_quote_drafts
 add column lakache_known_subtotal_usd numeric(15,2) generated always as
 (coalesce(purchase_usd,0)+coalesce(auction_usd,0)+coalesce(inland_usd,0)+coalesce(service_usd,0)+coalesce(shipping_usd,0)+coalesce(other_usd,0)) stored,
 add column lakache_total_usd numeric(15,2) generated always as
 (purchase_usd+auction_usd+inland_usd+service_usd+shipping_usd+other_usd) stored,
 add column customer_planning_total_usd numeric(15,2) generated always as
 (purchase_usd+auction_usd+inland_usd+service_usd+shipping_usd+other_usd+clearing_usd) stored;
comment on column public.crm_acquisition_quote_drafts.clearing_usd is 'Optional independent-agent destination cost estimate for customer budgeting only; excluded from Lakache charges. NULL means unknown. Never payable to Lakache under current scope.';
comment on column public.crm_acquisition_quote_drafts.other_usd is 'Other Lakache-managed charges only; exclude destination customs/clearing.';
comment on column public.crm_acquisition_quote_drafts.subtotal_usd is 'Legacy known planning subtotal including independent clearing when provided; not an amount payable to Lakache.';
comment on column public.crm_acquisition_quote_drafts.total_usd is 'Legacy all-cost planning total, not an amount payable to Lakache. Use lakache_total_usd for Lakache scope.';
comment on column public.crm_acquisition_quote_drafts.lakache_total_usd is 'Complete estimate for Lakache-managed acquisition/export/shipping scope only; NULL when any included charge is unknown.';
comment on column public.crm_acquisition_quote_drafts.customer_planning_total_usd is 'Optional overall customer budget estimate including independently arranged clearing. Not a Lakache quote or invoice.';

-- PROPOSED SQL — isolated CI only; not a hosted migration or customer issuance.
-- Apply after the existing acquisition quote draft and clearing exclusion migrations.
create table public.crm_acquisition_numbered_quotes (
 id uuid primary key default gen_random_uuid(),
 quote_number text not null unique,
 source_estimate_id uuid not null unique references public.crm_acquisition_quote_drafts(id) on delete restrict,
 inquiry_id uuid not null references public.crm_inquiries(id) on delete restrict,
 buyer_id uuid not null references public.crm_buyers(id) on delete restrict,
 candidate_id uuid not null references public.crm_acquisition_candidates(id) on delete restrict,
 vehicle text not null,
 vin text not null,
 purchase_usd numeric(12,2) not null check(purchase_usd>0),
 auction_usd numeric(12,2) not null check(auction_usd>=0),
 inland_usd numeric(12,2) not null check(inland_usd>=0),
 service_usd numeric(12,2) not null check(service_usd=1000+500*floor(purchase_usd/10000)),
 shipping_usd numeric(12,2) not null check(shipping_usd>=0),
 other_usd numeric(12,2) not null check(other_usd>=0),
 lakache_total_usd numeric(15,2) generated always as (purchase_usd+auction_usd+inland_usd+service_usd+shipping_usd+other_usd) stored,
 ngn_per_usd numeric(12,4) check(ngn_per_usd>0),
 fx_date date,
 indicative_total_ngn numeric generated always as (round((purchase_usd+auction_usd+inland_usd+service_usd+shipping_usd+other_usd)*ngn_per_usd,2)) stored,
 validity_hours smallint not null default 48 check(validity_hours=48),
 prepared_by uuid not null default auth.uid() references auth.users(id),
 prepared_at timestamptz not null default now(),
 check ((ngn_per_usd is null and fx_date is null) or (ngn_per_usd is not null and fx_date is not null))
);
comment on table public.crm_acquisition_numbered_quotes is 'Private prepared immutable quotation snapshots; not offers or invoices. Source estimate UUID is unique. Number reservation is not issuance.';
create index on public.crm_acquisition_numbered_quotes(inquiry_id,prepared_at desc);
create index on public.crm_acquisition_numbered_quotes(buyer_id);
create index on public.crm_acquisition_numbered_quotes(candidate_id);

create function public.crm_acquisition_numbered_quote_prepare() returns trigger
language plpgsql security invoker set search_path='' as $$
declare d public.crm_acquisition_quote_drafts%rowtype; bound_buyer uuid;
begin
 if not public.crm_acquisition_staff() or auth.uid() is null then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 select * into d from public.crm_acquisition_quote_drafts where id=new.source_estimate_id;
 if not found then raise exception 'Estimate unavailable' using errcode='22023'; end if;
 select i.buyer_id into bound_buyer
 from public.crm_inquiries i join public.crm_acquisition_candidates c on c.inquiry_id=i.id
 where i.id=d.inquiry_id and c.id=d.candidate_id and c.vehicle=d.vehicle and c.vin=d.vin
 and i.buyer_id is not null and i.status not in ('won','lost','closed') for update of i,c;
 if bound_buyer is null then raise exception 'Active current buyer/candidate required' using errcode='22023'; end if;
 if d.lakache_total_usd is null or d.purchase_usd<=0 or d.service_usd<>1000+500*floor(d.purchase_usd/10000) then
  raise exception 'Complete charges and approved fee required' using errcode='22023';
 end if;
 if d.fx_date is not null and d.fx_date>(now() at time zone 'UTC')::date then
  raise exception 'Review exchange-rate date' using errcode='22023';
 end if;
 new.inquiry_id:=d.inquiry_id; new.buyer_id:=bound_buyer; new.candidate_id:=d.candidate_id;
 new.vehicle:=d.vehicle; new.vin:=d.vin;
 new.purchase_usd:=d.purchase_usd; new.auction_usd:=d.auction_usd; new.inland_usd:=d.inland_usd;
 new.service_usd:=d.service_usd; new.shipping_usd:=d.shipping_usd; new.other_usd:=d.other_usd;
 new.ngn_per_usd:=d.ngn_per_usd; new.fx_date:=d.fx_date;
 new.prepared_by:=auth.uid(); new.prepared_at:=now(); new.validity_hours:=48;
 new.quote_number:='LAQ-'||to_char(new.prepared_at at time zone 'UTC','YYYY')||'-'||upper(substr(replace(new.id::text,'-',''),1,16));
 return new;
end $$;
revoke all on function public.crm_acquisition_numbered_quote_prepare() from public,anon,authenticated,service_role;
create trigger numbered_quote_prepare before insert on public.crm_acquisition_numbered_quotes
for each row execute function public.crm_acquisition_numbered_quote_prepare();
alter table public.crm_acquisition_numbered_quotes enable row level security;
revoke all on public.crm_acquisition_numbered_quotes from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_numbered_quotes to authenticated;
grant insert(source_estimate_id) on public.crm_acquisition_numbered_quotes to authenticated;
create policy numbered_quote_read on public.crm_acquisition_numbered_quotes for select to authenticated using ((select public.crm_acquisition_staff()));
create policy numbered_quote_prepare on public.crm_acquisition_numbered_quotes for insert to authenticated with check ((select public.crm_acquisition_staff()) and prepared_by=(select auth.uid()));

-- Reserved issuance record. NO client, staff or service-role write grant and no issuing endpoint.
-- A later reviewed server operation must bind the approved terms and revalidate current buyer/candidate,
-- availability, current fee, supersession and identity before inserting this single issuance event.
create table public.crm_acquisition_quote_issuances (
 quote_id uuid primary key references public.crm_acquisition_numbered_quotes(id) on delete restrict,
 issued_at timestamptz not null,
 expires_at timestamptz not null,
 issued_by uuid not null references auth.users(id),
 terms_version text not null check(length(btrim(terms_version)) between 1 and 200),
 check(expires_at=issued_at+interval '48 hours')
);
comment on table public.crm_acquisition_quote_issuances is 'Reserved for future controlled issuance; currently no API write access. 48-hour validity begins at issuance, NOT preparation.';
alter table public.crm_acquisition_quote_issuances enable row level security;
revoke all on public.crm_acquisition_quote_issuances from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_quote_issuances to authenticated;
create policy quote_issuance_staff_read on public.crm_acquisition_quote_issuances for select to authenticated using ((select public.crm_acquisition_staff()));

-- Proposed isolated staff preparation endpoint. Does not issue a quotation.
-- SECURITY INVOKER preserves the existing grants, RLS and immutable snapshot trigger.
create function public.crm_acquisition_prepare_quote(p_source uuid,p_inquiry uuid,p_buyer uuid,p_candidate uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare d public.crm_acquisition_quote_drafts%rowtype;
 existing public.crm_acquisition_numbered_quotes%rowtype;
 current_buyer uuid;
begin
 if auth.uid() is null or not public.crm_acquisition_staff() then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 if p_source is null or p_inquiry is null or p_buyer is null or p_candidate is null then
  raise exception 'Active inquiry, buyer and candidate required' using errcode='22023';
 end if;
 -- Lock the current inquiry and candidate through the preparation transaction.
 select i.buyer_id into current_buyer from public.crm_inquiries i
 where i.id=p_inquiry and i.status not in ('won','lost','closed') for update;
 if current_buyer is distinct from p_buyer then
  raise exception 'Inquiry buyer changed or inquiry is inactive' using errcode='22023';
 end if;
 select * into d from public.crm_acquisition_quote_drafts where id=p_source
 and inquiry_id=p_inquiry and candidate_id=p_candidate;
 if not found then raise exception 'Estimate unavailable for this inquiry and candidate' using errcode='22023';end if;
 perform 1 from public.crm_acquisition_candidates c where c.id=p_candidate and c.inquiry_id=p_inquiry
 and c.vehicle=d.vehicle and c.vin=d.vin for update;
 if not found then raise exception 'Candidate changed' using errcode='22023';end if;
 select * into existing from public.crm_acquisition_numbered_quotes where source_estimate_id=p_source;
 if found then
  if existing.buyer_id is distinct from p_buyer or existing.inquiry_id is distinct from p_inquiry or existing.candidate_id is distinct from p_candidate then
   raise exception 'Estimate already bound to another scope' using errcode='22023';
  end if;
  return existing.quote_number;
 end if;
 insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(p_source) returning * into existing;
 if existing.buyer_id is distinct from p_buyer or existing.inquiry_id is distinct from p_inquiry or existing.candidate_id is distinct from p_candidate then
  raise exception 'Quote scope mismatch' using errcode='22023';
 end if;
 return existing.quote_number;
end $$;
revoke all on function public.crm_acquisition_prepare_quote(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.crm_acquisition_prepare_quote(uuid,uuid,uuid,uuid) to authenticated;

-- Staff-only vehicle presentation snapshot, bound to an immutable numbered quote.
-- Saving is NOT issuance, acceptance, payment authorization or approval of terms.
create table public.crm_acquisition_customer_quote_snapshots (
 quote_id uuid primary key references public.crm_acquisition_numbered_quotes(id) on delete restrict,
 vehicle_details jsonb not null check (jsonb_typeof(vehicle_details)='object' and octet_length(vehicle_details::text)<=760000),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now()
);
alter table public.crm_acquisition_customer_quote_snapshots enable row level security;
revoke all on public.crm_acquisition_customer_quote_snapshots from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_customer_quote_snapshots to authenticated;
grant insert(quote_id,vehicle_details) on public.crm_acquisition_customer_quote_snapshots to authenticated;
create policy customer_quote_snapshot_read on public.crm_acquisition_customer_quote_snapshots for select to authenticated using ((select public.crm_acquisition_staff()));
create policy customer_quote_snapshot_insert on public.crm_acquisition_customer_quote_snapshots for insert to authenticated with check ((select public.crm_acquisition_staff()) and reviewed_by=(select auth.uid()));
create function public.crm_acquisition_customer_quote_snapshot_prepare()
returns trigger language plpgsql security invoker set search_path='' as $$
declare q public.crm_acquisition_numbered_quotes%rowtype;
 c public.crm_acquisition_candidates%rowtype;
 current_buyer uuid;
 expected jsonb;
begin
 if auth.uid() is null or not public.crm_acquisition_staff() then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 select * into q from public.crm_acquisition_numbered_quotes where id=new.quote_id;
 if not found then raise exception 'Quote unavailable' using errcode='22023'; end if;
 select i.buyer_id into current_buyer from public.crm_inquiries i
  where i.id=q.inquiry_id and i.status not in ('won','lost','closed') for update;
 if current_buyer is distinct from q.buyer_id then raise exception 'Inquiry changed' using errcode='22023'; end if;
 select * into c from public.crm_acquisition_candidates where id=q.candidate_id and inquiry_id=q.inquiry_id
  and vehicle=q.vehicle and vin=q.vin for update;
 if not found then raise exception 'Candidate changed' using errcode='22023'; end if;
 if exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id) then
  raise exception 'Already issued' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(c.photos) p
  where jsonb_typeof(p)<>'string' or (p #>> '{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' or length(p #>> '{}')>250000) then
  raise exception 'Invalid approved photos' using errcode='22023';
 end if;
 expected:=jsonb_build_object('photos',c.photos,'mileage',c.mileage,'mileage_unit',c.mileage_unit,
  'title_status',c.title_status,'condition_summary',c.condition_summary);
 if new.vehicle_details is distinct from expected then
  raise exception 'Vehicle details changed; reopen preview' using errcode='22023';
 end if;
 new.vehicle_details:=expected;
 new.reviewed_by:=auth.uid();
 new.reviewed_at:=now();
 return new;
end $$;
revoke all on function public.crm_acquisition_customer_quote_snapshot_prepare() from public,anon,authenticated,service_role;
create trigger customer_quote_snapshot_prepare before insert on public.crm_acquisition_customer_quote_snapshots
 for each row execute function public.crm_acquisition_customer_quote_snapshot_prepare();
comment on table public.crm_acquisition_customer_quote_snapshots is 'Immutable internal vehicle presentation review. One per numbered quote. Not an issued quotation or agreement.';

-- Add staff-reviewed equipment to new candidate and immutable quotation presentations.
-- Existing presentations remain unchanged. No issuance, reconciliation or procurement permissions.
create function public.crm_acquisition_valid_vehicle_features(features jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare item jsonb; label_text text; detail_text text; seen text[]:=array[]::text[];
begin
 if jsonb_typeof(features) is distinct from 'array' then return false; end if;
 if jsonb_array_length(features)>24 or octet_length(features::text)>12000 then return false; end if;
 for item in select value from pg_catalog.jsonb_array_elements(features) loop
  if jsonb_typeof(item) is distinct from 'object' then return false; end if;
  if jsonb_typeof(item->'label') is distinct from 'string' or jsonb_typeof(item->'detail') is distinct from 'string'
   or item-array['label','detail'] is distinct from '{}'::jsonb then return false; end if;
  label_text:=item->>'label'; detail_text:=item->>'detail';
  if char_length(label_text) not between 1 and 100 or char_length(detail_text) not between 1 and 300
   or btrim(label_text)<>label_text or btrim(detail_text)<>detail_text
   or label_text ~ '[[:cntrl:]|]' or detail_text ~ '[[:cntrl:]|]'
   or lower(label_text)=any(seen) then return false; end if;
  seen:=array_append(seen,lower(label_text));
 end loop;
 return true;
end $$;
revoke all on function public.crm_acquisition_valid_vehicle_features(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.crm_acquisition_valid_vehicle_features(jsonb) to authenticated;
alter table public.crm_acquisition_candidates add column vehicle_features jsonb not null default '[]'::jsonb
 constraint crm_acquisition_vehicle_features_valid check(public.crm_acquisition_valid_vehicle_features(vehicle_features));
comment on column public.crm_acquisition_candidates.vehicle_features is 'Staff-confirmed equipment for this specific vehicle only, never trim-inferred; customer-safe labels and descriptions.';
alter table public.crm_acquisition_customer_quote_snapshots
 drop constraint crm_acquisition_customer_quote_snapshots_vehicle_details_check,
 add constraint crm_acquisition_customer_quote_snapshots_vehicle_details_check
 check (jsonb_typeof(vehicle_details)='object' and octet_length(vehicle_details::text)<=780000);
create or replace function public.crm_acquisition_customer_quote_snapshot_prepare()
returns trigger language plpgsql security invoker set search_path='' as $$
declare q public.crm_acquisition_numbered_quotes%rowtype;
 c public.crm_acquisition_candidates%rowtype;
 current_buyer uuid;
 expected jsonb;
begin
 if auth.uid() is null or not public.crm_acquisition_staff() then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 select * into q from public.crm_acquisition_numbered_quotes where id=new.quote_id;
 if not found then raise exception 'Quote unavailable' using errcode='22023'; end if;
 select i.buyer_id into current_buyer from public.crm_inquiries i
  where i.id=q.inquiry_id and i.status not in ('won','lost','closed') for update;
 if current_buyer is distinct from q.buyer_id then raise exception 'Inquiry changed' using errcode='22023'; end if;
 select * into c from public.crm_acquisition_candidates where id=q.candidate_id and inquiry_id=q.inquiry_id
  and vehicle=q.vehicle and vin=q.vin for update;
 if not found then raise exception 'Candidate changed' using errcode='22023'; end if;
 if exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id) then
  raise exception 'Already issued' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(c.photos) p
  where jsonb_typeof(p)<>'string' or (p #>> '{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' or length(p #>> '{}')>250000) then
  raise exception 'Invalid approved photos' using errcode='22023';
 end if;
 expected:=jsonb_build_object('photos',c.photos,'mileage',c.mileage,'mileage_unit',c.mileage_unit,
  'title_status',c.title_status,'condition_summary',c.condition_summary,
  'purchase_method',case c.purchase_method when 'Auction' then 'auction_bid' when 'Direct purchase' then 'buy_now' when 'Buy Now' then 'buy_now' else 'unknown' end,
  'vehicle_features',c.vehicle_features);
 if new.vehicle_details is distinct from expected then
  raise exception 'Vehicle details changed; reopen preview' using errcode='22023';
 end if;
 new.vehicle_details:=expected;
 new.reviewed_by:=auth.uid();
 new.reviewed_at:=now();
 return new;
end $$;
revoke all on function public.crm_acquisition_customer_quote_snapshot_prepare() from public,anon,authenticated,service_role;

-- Adapt internal shipping choice only; no QA projection or recipient table.
alter table public.crm_acquisition_quote_drafts add column shipping_method text check (shipping_method in ('shared_container','dedicated_container','roro','custom'));
alter table public.crm_acquisition_quote_drafts alter column shipping_method set default 'shared_container';
-- Preserve NULL for estimates predating this review. Require an actual choice for every new estimate.
alter table public.crm_acquisition_quote_drafts add constraint new_estimate_shipping_method check (shipping_method is not null) not valid;
grant select(shipping_method), insert(shipping_method) on public.crm_acquisition_quote_drafts to authenticated;
alter table public.crm_acquisition_numbered_quotes add column shipping_method text check (shipping_method in ('shared_container','dedicated_container','roro','custom'));
create function public.crm_acquisition_copy_shipping_method() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 select d.shipping_method into new.shipping_method from public.crm_acquisition_quote_drafts d where d.id=new.source_estimate_id;
 if not found then raise exception 'Estimate unavailable' using errcode='22023'; end if;
 return new;
end $$;
revoke all on function public.crm_acquisition_copy_shipping_method() from public,anon,authenticated,service_role;
create trigger numbered_quote_shipping_method before insert on public.crm_acquisition_numbered_quotes for each row execute function public.crm_acquisition_copy_shipping_method();

-- A production candidate must fail closed if grants permit direct writes to issuance.
do $check$ begin
 if has_table_privilege('authenticated','public.crm_acquisition_quote_issuances','INSERT') or has_table_privilege('service_role','public.crm_acquisition_quote_issuances','INSERT') or has_table_privilege('anon','public.crm_acquisition_numbered_quotes','SELECT') then raise exception 'COMMERCIAL_DRAFT_GRANT_FAILED'; end if;
end $check$;
commit;
