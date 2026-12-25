-- Synthetic preview only. Never include in production migrations.
begin;
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create table crm_qa_private.signed_delivery_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 test_whatsapp text check(test_whatsapp ~ '^\+[1-9][0-9]{7,14}$')
);
insert into crm_qa_private.signed_delivery_config default values;
create table crm_qa_private.signed_delivery_outbox (
 receipt_id uuid not null references public.crm_qa_agreement_signatures(receipt_id),
 channel text not null check(channel in ('email','whatsapp')),
 recipient text not null,
 snapshot jsonb not null,
 state text not null default 'queued' check(state in ('queued','processing','accepted','blocked','unknown','failed')),
 provider_id text,
 document_sha256 text,
 pdf_base64 text,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(receipt_id,channel)
);
alter table crm_qa_private.signed_delivery_config enable row level security;
alter table crm_qa_private.signed_delivery_outbox enable row level security;
revoke all on crm_qa_private.signed_delivery_config,crm_qa_private.signed_delivery_outbox from public,anon,authenticated,service_role;
-- Private definer, cannot be called by clients. The source is server-recorded QA data only.
create function crm_qa_private.enqueue_signed_delivery(p_reference uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v record; c record; payload jsonb;
begin
 select * into c from crm_qa_private.signed_delivery_config where singleton;
 if not coalesce(c.enabled,false) then return; end if;
 select q.quote_number,q.vehicle,q.vin,q.mileage,q.mileage_unit,q.title_status,q.purchase_method,
  q.purchase_usd,q.auction_usd,q.service_usd,q.inland_usd,q.shipping_usd,q.other_usd,q.total_usd,
  a.document_version,a.document_text,a.recorded_at,s.receipt_id,s.signer_name,s.signed_at,u.email
 into v from public.crm_qa_recipient_quotes q
 join public.crm_qa_agreement_reviews a using(access_reference)
 join public.crm_qa_agreement_signatures s using(access_reference)
 join auth.users u on u.id=q.recipient_id
 where q.access_reference=p_reference and s.confirmed and s.signer_name='QA Test Customer'
 and a.document_version='qa-agreement-rehearsal-v1' and q.vehicle like '%QA ONLY%'
 and q.revoked_at is null and q.access_expires_at>clock_timestamp()
 and u.email_confirmed_at is not null and not u.is_anonymous
 and (u.banned_until is null or u.banned_until<=now())
 and lower(u.email)='henryu@lakacheautos.com'
 and not exists(select 1 from public.crm_acquisition_quote_issuances i where i.quote_id=q.quote_id);
 if not found then return; end if;
 payload=to_jsonb(v)-'email';
 insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot)
 values(v.receipt_id,'email',lower(v.email),payload) on conflict do nothing;
 if c.test_whatsapp is not null then
  insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot,state)
  values(v.receipt_id,'whatsapp',c.test_whatsapp,payload,'blocked') on conflict do nothing;
 end if;
end $$;
revoke all on function crm_qa_private.enqueue_signed_delivery(uuid) from public,anon,authenticated,service_role;
create function crm_qa_private.on_qa_signature_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform crm_qa_private.enqueue_signed_delivery(new.access_reference);
 return new;
end $$;
revoke all on function crm_qa_private.on_qa_signature_delivery() from public,anon,authenticated,service_role;
create trigger qa_signed_delivery_after_insert after insert on public.crm_qa_agreement_signatures
 for each row execute function crm_qa_private.on_qa_signature_delivery();
comment on table crm_qa_private.signed_delivery_outbox is 'QA-only immutable signed source snapshots. Accepted means provider accepted, not delivered. No real agreement or payment authorization.';
commit;
