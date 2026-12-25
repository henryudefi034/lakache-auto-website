-- Disposable test-only projection. Never apply to hosted databases or add to migrations.
-- Deliberately no publication/issuance endpoint, anonymous grants or client writes.
do $$ begin
 if current_setting('crm.qa_recipient_fixture',true) is distinct from 'local-disposable-only' then
  raise exception 'This fixture is restricted to the guarded local integration test';
 end if;
end $$;
create table public.crm_qa_recipient_quotes (
 access_reference uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references auth.users(id),
 quote_id uuid not null references public.crm_acquisition_customer_quote_snapshots(quote_id),
 quote_number text not null,
 vehicle text not null,
 vin text not null,
 mileage numeric,
 mileage_unit text,
 title_status text,
 condition_summary text,
 photos jsonb not null,
 purchase_usd numeric(12,2) not null,
 auction_usd numeric(12,2) not null,
 service_usd numeric(12,2) not null,
 inland_usd numeric(12,2) not null,
 shipping_usd numeric(12,2) not null,
 other_usd numeric(12,2) not null,
 total_usd numeric(15,2) generated always as (purchase_usd+auction_usd+service_usd+inland_usd+shipping_usd+other_usd) stored,
 access_expires_at timestamptz not null,
 revoked_at timestamptz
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
comment on table public.crm_qa_recipient_quotes is 'Local QA projection only, not an offer or invoice. No real customer data, no issuance, payment, agreement, or delivery capability.';
