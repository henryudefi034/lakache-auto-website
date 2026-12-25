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
