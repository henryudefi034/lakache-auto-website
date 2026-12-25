-- Preview-only synthetic recipient projection. Never apply to production or add to main migrations.
-- Install only after verifying the dedicated preview project, using an explicit operator transaction.
-- No recipient rows are provisioned by this script. No public or staff write endpoint.
-- Deliberately no publication/issuance endpoint, anonymous grants or client writes.
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create table public.crm_qa_recipient_quotes (
 access_reference uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references auth.users(id),
 quote_id uuid not null references public.crm_acquisition_customer_quote_snapshots(quote_id),
 quote_number text not null,
 vehicle text not null check (vehicle like 'Synthetic %' or vehicle like '% — QA ONLY'),
 vin text not null,
 mileage numeric,
 mileage_unit text,
 title_status text,
 condition_summary text,
 photos jsonb not null check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 12),
 purchase_usd numeric(12,2) not null check (purchase_usd > 0),
 auction_usd numeric(12,2) not null check (auction_usd >= 0),
 service_usd numeric(12,2) not null check (service_usd >= 0),
 inland_usd numeric(12,2) not null check (inland_usd >= 0),
 shipping_usd numeric(12,2) not null check (shipping_usd >= 0),
 other_usd numeric(12,2) not null check (other_usd >= 0),
 total_usd numeric(15,2) generated always as (purchase_usd+auction_usd+service_usd+inland_usd+shipping_usd+other_usd) stored,
 created_at timestamptz not null default now(),
 access_expires_at timestamptz not null check (access_expires_at <= created_at + interval '24 hours'),
 revoked_at timestamptz,
 unique (recipient_id, quote_id)
);
alter table public.crm_qa_recipient_quotes enable row level security;
revoke all on public.crm_qa_recipient_quotes from public,anon,authenticated,service_role;
grant select(access_reference,quote_number,vehicle,vin,mileage,mileage_unit,title_status,condition_summary,photos,
 purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,total_usd,access_expires_at)
 on public.crm_qa_recipient_quotes to authenticated;
create index qa_recipient_lookup on public.crm_qa_recipient_quotes(recipient_id,access_reference);
create policy qa_recipient_quote_read on public.crm_qa_recipient_quotes for select to authenticated
 using (recipient_id=(select auth.uid())
 and (select auth.jwt()->>'is_anonymous')='false'
 and revoked_at is null and access_expires_at>now());
comment on table public.crm_qa_recipient_quotes is 'Synthetic preview projection only, not an offer or invoice. No real customer data, no issuance, payment, agreement, or delivery capability.';
