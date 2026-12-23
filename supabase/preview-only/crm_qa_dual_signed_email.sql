-- Synthetic preview only. Customer and owner inboxes are allowlisted; never backfill or resend earlier receipts.
do $$ begin if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic-only deployment guard required'; end if; end $$;
alter table crm_qa_private.signed_delivery_config add column test_customer_email text check(test_customer_email=lower(test_customer_email) and length(test_customer_email)<=254 and test_customer_email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}$' and test_customer_email<>'henryu@lakacheautos.com');
alter table crm_qa_private.signed_delivery_outbox drop constraint signed_delivery_outbox_channel_check, add constraint signed_delivery_outbox_channel_check check(channel in ('email','email_owner','whatsapp'));
create or replace function crm_qa_private.enqueue_signed_delivery(p_reference uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v record; c record; payload jsonb;
begin
 select * into c from crm_qa_private.signed_delivery_config where singleton;
 if not coalesce(c.enabled,false) then return; end if;
 select q.quote_number,q.vehicle,q.vin,q.mileage,q.mileage_unit,q.title_status,q.purchase_method,q.shipping_method,
  q.purchase_usd,q.auction_usd,q.service_usd,q.inland_usd,q.shipping_usd,q.other_usd,q.total_usd,
  a.document_version,a.document_text,a.recorded_at,s.receipt_id,s.signer_name,s.signed_at,u.email
 into v from public.crm_qa_recipient_quotes q
 join public.crm_qa_agreement_reviews a using(access_reference)
 join public.crm_qa_agreement_signatures s using(access_reference)
 join auth.users u on u.id=q.recipient_id
 where q.access_reference=p_reference and s.confirmed and s.signer_name='QA Test Customer'
 and (a.document_version='qa-agreement-rehearsal-v1' or (a.document_version='qa-agreement-rehearsal-v2' and q.shipping_method is not null and q.other_usd=0)) and q.vehicle like '%QA ONLY%'
 and q.revoked_at is null and q.access_expires_at>clock_timestamp()
 and u.email_confirmed_at is not null and not u.is_anonymous
 and (u.banned_until is null or u.banned_until<=now())
 and (lower(u.email)='henryu@lakacheautos.com' or (a.document_version='qa-agreement-rehearsal-v2' and lower(u.email)=c.test_customer_email))
 and not exists(select 1 from public.crm_acquisition_quote_issuances i where i.quote_id=q.quote_id);
 if not found then return; end if;
 if v.document_version='qa-agreement-rehearsal-v2' then
  payload=(to_jsonb(v)-'email')||jsonb_build_object('customer_email',lower(v.email));
 else
  payload=to_jsonb(v)-'email'-'shipping_method';
 end if;
 insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot)
 values(v.receipt_id,'email',lower(v.email),payload) on conflict do nothing;
 if lower(v.email)<>'henryu@lakacheautos.com' then
  insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot)
  values(v.receipt_id,'email_owner','henryu@lakacheautos.com',payload) on conflict do nothing;
 end if;
 -- Alternate customer inbox is for email rehearsal only; do not enqueue a WhatsApp notification.
 if c.test_whatsapp is not null and lower(v.email)='henryu@lakacheautos.com' then
  insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot,state)
  values(v.receipt_id,'whatsapp',c.test_whatsapp,payload,'blocked') on conflict do nothing;
 end if;
end $$;
revoke all on function crm_qa_private.enqueue_signed_delivery(uuid) from public,anon,authenticated,service_role;
create or replace function crm_qa_private.claim_signed_email(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v jsonb;
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 with candidate as (
 select o.receipt_id from crm_qa_private.signed_delivery_outbox o
 join public.crm_qa_agreement_signatures s using(receipt_id)
 join public.crm_qa_recipient_quotes q using(access_reference)
 join auth.users u on u.id=q.recipient_id
 where o.channel='email' and o.state='queued' and (o.recipient='henryu@lakacheautos.com' or (o.snapshot->>'document_version'='qa-agreement-rehearsal-v2' and o.snapshot->>'customer_email'=o.recipient and exists(select 1 from crm_qa_private.signed_delivery_config cfg where cfg.singleton and cfg.test_customer_email=o.recipient)))
 and q.revoked_at is null and lower(u.email)=o.recipient and u.email_confirmed_at is not null
 and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
 and exists(select 1 from crm_qa_private.signed_delivery_config where singleton and enabled)
 and not exists(select 1 from public.crm_acquisition_quote_issuances i where i.quote_id=q.quote_id)
 order by o.created_at limit 1 for update of o skip locked
 )
 update crm_qa_private.signed_delivery_outbox o set state='processing',updated_at=clock_timestamp()
 from candidate c where o.receipt_id=c.receipt_id and o.channel='email'
 returning jsonb_build_object('receipt_id',o.receipt_id,'recipient',o.recipient,'snapshot',o.snapshot) into v;
 return v;
end $$;

-- Owner copy claims only an already archived canonical signed customer PDF. It never renders again.
create function crm_qa_private.claim_signed_owner_email(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v jsonb;
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 with candidate as (
 select o.receipt_id,e.pdf_base64,e.document_sha256 from crm_qa_private.signed_delivery_outbox o
 join crm_qa_private.signed_delivery_outbox e on e.receipt_id=o.receipt_id and e.channel='email'
 join public.crm_qa_agreement_signatures s on s.receipt_id=o.receipt_id
 join public.crm_qa_recipient_quotes q using(access_reference)
 join auth.users u on u.id=q.recipient_id
 where o.channel='email_owner' and o.state='queued' and o.recipient='henryu@lakacheautos.com'
 and e.recipient<>o.recipient and e.recipient=lower(u.email) and u.email_confirmed_at is not null and not u.is_anonymous
 and (u.banned_until is null or u.banned_until<=now()) and q.revoked_at is null
 and o.snapshot=e.snapshot and o.snapshot->>'document_version'='qa-agreement-rehearsal-v2' and o.snapshot->>'customer_email'=e.recipient
 and e.pdf_base64 is not null and e.document_sha256 is not null and e.state in ('accepted','failed','unknown','blocked')
 and exists(select 1 from crm_qa_private.signed_delivery_config c where c.singleton and c.enabled and c.test_customer_email=e.recipient)
 and not exists(select 1 from public.crm_acquisition_quote_issuances i where i.quote_id=q.quote_id)
 order by o.created_at limit 1 for update of o skip locked
 ) update crm_qa_private.signed_delivery_outbox o set state='processing',pdf_base64=c.pdf_base64,document_sha256=c.document_sha256,updated_at=clock_timestamp()
 from candidate c where o.receipt_id=c.receipt_id and o.channel='email_owner'
 returning jsonb_build_object('receipt_id',o.receipt_id,'recipient',o.recipient,'snapshot',o.snapshot,'pdf_base64',o.pdf_base64,'document_sha256',o.document_sha256) into v;
 return v;
end $$;
create function crm_qa_private.finish_signed_owner_email(p_token text,p_receipt uuid,p_state text,p_provider text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501';end if;
 if p_state not in ('accepted','failed','unknown','blocked') or (p_state='accepted' and (p_provider is null or length(p_provider)>200)) then return false;end if;
 update crm_qa_private.signed_delivery_outbox set state=p_state,provider_id=p_provider,updated_at=clock_timestamp()
 where receipt_id=p_receipt and channel='email_owner' and state='processing' and (p_state<>'accepted' or pdf_base64 is not null);
 return found;
end $$;
revoke all on function crm_qa_private.claim_signed_owner_email(text),crm_qa_private.finish_signed_owner_email(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.claim_signed_owner_email(text),crm_qa_private.finish_signed_owner_email(text,uuid,text,text) to service_role;
create function public.crm_qa_claim_signed_owner_email(p_token text) returns jsonb language sql security invoker set search_path='' as $$ select crm_qa_private.claim_signed_owner_email(p_token) $$;
create function public.crm_qa_finish_signed_owner_email(p_token text,p_receipt uuid,p_state text,p_provider text) returns boolean language sql security invoker set search_path='' as $$ select crm_qa_private.finish_signed_owner_email(p_token,p_receipt,p_state,p_provider) $$;
revoke all on function public.crm_qa_claim_signed_owner_email(text),public.crm_qa_finish_signed_owner_email(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_claim_signed_owner_email(text),public.crm_qa_finish_signed_owner_email(text,uuid,text,text) to service_role;
-- Preserve the existing minute schedule, token lookup, and exact preview host. Run only with eligible work.
select cron.alter_job(jobid,command:=$cron$
select net.http_post(url:='https://wxaktlpviyzwxhfqsexq.supabase.co/functions/v1/crm-qa-signed-delivery',headers:=jsonb_build_object('Content-Type','application/json','x-qa-worker-token',(select decrypted_secret from vault.decrypted_secrets where name='crm_qa_signed_delivery_worker_token')),body:='{}'::jsonb,timeout_milliseconds:=55000)
where exists (select 1 from crm_qa_private.signed_delivery_config where singleton and enabled)
and (exists(select 1 from crm_qa_private.signed_delivery_outbox where channel='email' and state='queued') or exists(select 1 from crm_qa_private.signed_delivery_outbox o join crm_qa_private.signed_delivery_outbox e on e.receipt_id=o.receipt_id and e.channel='email' where o.channel='email_owner' and o.state='queued' and e.pdf_base64 is not null and e.state in ('accepted','failed','unknown','blocked')));
$cron$) from cron.job where jobname='crm-qa-signed-email-delivery';
