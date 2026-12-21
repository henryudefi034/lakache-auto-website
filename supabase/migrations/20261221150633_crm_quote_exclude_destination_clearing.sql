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
