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
 and i.buyer_id is not null and i.status not in ('won','lost','closed');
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
