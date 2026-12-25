-- Synthetic preview only: operator-curated customer-facing equipment and purchase method.
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
alter table public.crm_qa_recipient_quotes
 add column purchase_method text not null default 'unknown' check (purchase_method in ('unknown','buy_now','auction_bid')),
 add column vehicle_features jsonb not null default '[]'::jsonb check (
 case when jsonb_typeof(vehicle_features)='array' then
 jsonb_array_length(vehicle_features)<=24 and octet_length(vehicle_features::text)<=12000
 and not jsonb_path_exists(vehicle_features, '$[*] ? (@.type() != "object" || @.label.type() != "string" || @.detail.type() != "string")')
 else false end);
grant select(purchase_method,vehicle_features) on public.crm_qa_recipient_quotes to authenticated;
comment on column public.crm_qa_recipient_quotes.vehicle_features is 'Operator-reviewed, customer-safe labels and plain-language descriptions only; never inferred from trim or copied from private notes.';
comment on column public.crm_qa_recipient_quotes.purchase_method is 'Unknown unless reviewed; auction_bid uses purchase_usd as approved maximum vehicle bid in the synthetic illustration.';
