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
