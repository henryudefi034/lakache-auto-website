-- Proposed additive CRM migration. Never apply to CMS or live CRM without review.
begin;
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
create table public.crm_acquisition_shares (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.crm_acquisition_requests(inquiry_id) on delete restrict,
  buyer_id uuid not null references public.crm_buyers(id) on delete restrict,
  token_hash bytea unique not null check(octet_length(token_hash)=32),
  snapshot jsonb not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  gateway_window timestamptz not null default '-infinity',
  gateway_count integer not null default 0 check(gateway_count between 0 and 10)
);
create table public.crm_acquisition_feedback (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.crm_acquisition_shares(id) on delete restrict,
  candidate_id uuid not null references public.crm_acquisition_candidates(id) on delete restrict,
  response text not null check(response in ('interested','more_information','declined')),
  message text not null default '' check(length(message)<=1000),
  created_at timestamptz not null default now()
);
create index on public.crm_acquisition_candidates(inquiry_id);
create index on public.crm_acquisition_shares(inquiry_id);
create index on public.crm_acquisition_feedback(share_id,created_at);
-- Existing CRM administrator membership + AAL2; no client-supplied role.
create function public.crm_acquisition_staff() returns boolean language sql stable security definer
set search_path = '' as $$
select coalesce(auth.jwt()->>'aal'='aal2',false) and exists(select 1 from public.crm_admins a where a.user_id=auth.uid());
$$;
revoke all on function public.crm_acquisition_staff() from public,anon,authenticated;
grant execute on function public.crm_acquisition_staff() to authenticated;
alter table public.crm_acquisition_requests enable row level security;
alter table public.crm_acquisition_candidates enable row level security;
alter table public.crm_acquisition_shares enable row level security;
alter table public.crm_acquisition_feedback enable row level security;
revoke all on public.crm_acquisition_requests,public.crm_acquisition_candidates,public.crm_acquisition_shares,public.crm_acquisition_feedback from public,anon,authenticated;
grant select,insert,update on public.crm_acquisition_requests,public.crm_acquisition_candidates to authenticated;
grant select(id,inquiry_id,created_at,expires_at,revoked_at) on public.crm_acquisition_shares to authenticated;
grant select on public.crm_acquisition_feedback to authenticated;
create policy acq_staff_requests on public.crm_acquisition_requests for all to authenticated using(public.crm_acquisition_staff()) with check(public.crm_acquisition_staff());
create policy acq_staff_candidates on public.crm_acquisition_candidates for all to authenticated using(public.crm_acquisition_staff()) with check(public.crm_acquisition_staff());
create policy acq_staff_shares on public.crm_acquisition_shares for select to authenticated using(public.crm_acquisition_staff());
create policy acq_staff_feedback on public.crm_acquisition_feedback for select to authenticated using(public.crm_acquisition_staff());
-- Release an explicitly selected immutable customer projection, not the private rows.
-- Token is generated locally from 32 cryptographically random bytes and never stored in plaintext.
create function public.crm_acquisition_share(p_inquiry uuid,p_candidates uuid[],p_token text)
returns uuid language plpgsql security definer set search_path='' as $$
declare payload jsonb; share_id uuid; buyer uuid; n int;
begin
 if not public.crm_acquisition_staff() then raise exception 'Unavailable' using errcode='42501'; end if;
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_candidates is null or cardinality(p_candidates) not between 1 and 8 then raise exception 'Invalid selection'; end if;
 select i.buyer_id into buyer from public.crm_inquiries i join public.crm_acquisition_requests r on r.inquiry_id=i.id where i.id=p_inquiry and i.buyer_id is not null and i.status not in ('won','lost','closed') for update of i;
 if not found then raise exception 'Invalid request'; end if;
 -- serialize releases for this inquiry; prior links revoked on a new release
 perform 1 from public.crm_acquisition_requests r where r.inquiry_id=p_inquiry for update;
 select count(*),jsonb_agg(jsonb_build_object(
  'id',c.id,'vehicle',c.vehicle,'source',c.source,'purchase_method',c.purchase_method,'fuel_type',c.fuel_type,'assessment',c.assessment,'vin',c.vin,'mileage',c.mileage,'mileage_unit',c.mileage_unit,
  'title_status',c.title_status,'condition_summary',c.condition_summary,'acquisition_estimate',c.acquisition_estimate,
  'service_fee',c.service_fee,'shipping_estimate',c.shipping_estimate,'currency',c.currency,
  'customer_note',c.customer_note,'photos',c.photos
 ) order by c.created_at,c.id) into n,payload
 from public.crm_acquisition_candidates c where c.inquiry_id=p_inquiry and c.id=any(p_candidates)
 and not exists(select 1 from jsonb_array_elements(c.photos) p where jsonb_typeof(p)<>'string' or (p #>> '{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' or length(p #>> '{}')>250000);
 if n<>cardinality(p_candidates) or payload is null or octet_length(payload::text)>6100000 then raise exception 'Invalid candidates'; end if;
 update public.crm_acquisition_shares set revoked_at=now() where inquiry_id=p_inquiry and revoked_at is null;
 insert into public.crm_acquisition_shares(inquiry_id,buyer_id,token_hash,snapshot,created_by,expires_at)
 values(p_inquiry,buyer,sha256(convert_to(p_token,'UTF8')),payload,auth.uid(),now()+interval '7 days') returning id into share_id;
 return share_id;
end; $$;
create function public.crm_acquisition_revoke(p_share uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.crm_acquisition_staff() then raise exception 'Unavailable' using errcode='42501'; end if;
 update public.crm_acquisition_shares set revoked_at=now() where id=p_share and revoked_at is null;
 return found;
end; $$;
-- Only a valid active bearer link can read its own approved snapshot. No identifying details or internal fields.
create function public.crm_acquisition_review(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
 select jsonb_build_object('candidates',s.snapshot,'expires_at',s.expires_at) into payload
 from public.crm_acquisition_shares s join public.crm_inquiries i on i.id=s.inquiry_id and i.buyer_id=s.buyer_id where s.token_hash=sha256(convert_to(p_token,'UTF8')) and s.revoked_at is null and s.expires_at>now() and i.status not in ('won','lost','closed');
 return payload;
end; $$;
-- Feedback is non-binding. Serialize per link and cap event count; no arbitrary notes on other requests.
create function public.crm_acquisition_respond(p_token text,p_candidate uuid,p_response text,p_message text) returns boolean language plpgsql security definer set search_path='' as $$
declare s public.crm_acquisition_shares%rowtype;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_candidate is null or p_response is null or p_response not in ('interested','more_information','declined') or length(coalesce(p_message,''))>1000 then return false; end if;
 select sh.* into s from public.crm_acquisition_shares sh join public.crm_inquiries i on i.id=sh.inquiry_id and i.buyer_id=sh.buyer_id where sh.token_hash=sha256(convert_to(p_token,'UTF8')) and sh.revoked_at is null and sh.expires_at>now() and i.status not in ('won','lost','closed') for update of sh;
 if not found or not exists(select 1 from jsonb_array_elements(s.snapshot) c where c->>'id'=p_candidate::text) then return false; end if;
 if (select count(*) from public.crm_acquisition_feedback f where f.share_id=s.id)>=40 then return false; end if;
 insert into public.crm_acquisition_feedback(share_id,candidate_id,response,message) values(s.id,p_candidate,p_response,coalesce(p_message,''));
 return true;
end; $$;
revoke all on function public.crm_acquisition_share(uuid,uuid[],text),public.crm_acquisition_revoke(uuid),public.crm_acquisition_review(text),public.crm_acquisition_respond(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.crm_acquisition_share(uuid,uuid[],text),public.crm_acquisition_revoke(uuid) to authenticated;
-- Public browser requests must pass the server-only gateway; no direct RPC access.
revoke all on function public.crm_acquisition_review(text),public.crm_acquisition_respond(text,uuid,text,text) from public,anon,authenticated,service_role;
create table public.crm_acquisition_gateway_quota (
 singleton boolean primary key default true check(singleton),
 window_start timestamptz not null default '-infinity',
 request_count integer not null default 0 check(request_count between 0 and 60)
);
insert into public.crm_acquisition_gateway_quota(singleton) values(true);
alter table public.crm_acquisition_gateway_quota enable row level security;
revoke all on public.crm_acquisition_gateway_quota from public,anon,authenticated,service_role;
create function public.crm_acquisition_gateway(p_action text,p_token text,p_candidate uuid default null,p_response text default null,p_message text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare w timestamptz; sid uuid; payload jsonb;
begin
 -- The singleton serializes limits across instances without unbounded attacker-controlled keys.
 perform 1 from public.crm_acquisition_gateway_quota where singleton for update;
 w:=date_trunc('minute',clock_timestamp());
 update public.crm_acquisition_gateway_quota set request_count=case when window_start=w then request_count+1 else 1 end,window_start=w
 where singleton and (window_start<>w or request_count<60);
 if not found then return jsonb_build_object('status',429); end if;
 if p_action is null or p_action not in ('review','respond') or p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('status',400); end if;
 select sh.id into sid from public.crm_acquisition_shares sh join public.crm_inquiries i on i.id=sh.inquiry_id and i.buyer_id=sh.buyer_id
 where sh.token_hash=sha256(convert_to(p_token,'UTF8')) and sh.revoked_at is null and sh.expires_at>now() and i.status not in ('won','lost','closed') for update of sh;
 if not found then return jsonb_build_object('status',404); end if;
 update public.crm_acquisition_shares set gateway_count=case when gateway_window=w then gateway_count+1 else 1 end,gateway_window=w
 where id=sid and (gateway_window<>w or gateway_count<10);
 if not found then return jsonb_build_object('status',429); end if;
 if p_action='review' then
  payload:=public.crm_acquisition_review(p_token);
  if payload is null then return jsonb_build_object('status',404); end if;
  return jsonb_build_object('status',200,'data',payload);
 end if;
 if not public.crm_acquisition_respond(p_token,p_candidate,p_response,p_message) then return jsonb_build_object('status',404); end if;
 return jsonb_build_object('status',200,'data',true);
end; $$;
revoke all on function public.crm_acquisition_gateway(text,text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.crm_acquisition_gateway(text,text,uuid,text,text) to service_role;
commit;
