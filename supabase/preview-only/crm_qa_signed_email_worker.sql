-- Dedicated preview worker; no customer or anonymous RPC privileges.
begin;
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
 perform vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,'crm_qa_signed_delivery_worker_token');
end $$;
create function crm_qa_private.worker_authorized(p_token text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(length(p_token)=72 and exists(select 1 from vault.decrypted_secrets where name='crm_qa_signed_delivery_worker_token' and decrypted_secret=p_token),false)
$$;
revoke all on function crm_qa_private.worker_authorized(text) from public,anon,authenticated,service_role;
create function crm_qa_private.claim_signed_email(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v jsonb;
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 with candidate as (
 select o.receipt_id from crm_qa_private.signed_delivery_outbox o
 join public.crm_qa_agreement_signatures s using(receipt_id)
 join public.crm_qa_recipient_quotes q using(access_reference)
 join auth.users u on u.id=q.recipient_id
 where o.channel='email' and o.state='queued' and o.recipient='henryu@lakacheautos.com'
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
create function crm_qa_private.archive_signed_email(p_token text,p_receipt uuid,p_pdf text,p_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 if length(p_pdf) not between 100 and 300000 or p_hash !~ '^[a-f0-9]{64}$' then return false; end if;
 update crm_qa_private.signed_delivery_outbox set pdf_base64=p_pdf,document_sha256=p_hash,updated_at=clock_timestamp()
 where receipt_id=p_receipt and channel='email' and state='processing' and pdf_base64 is null;
 return found;
end $$;
create function crm_qa_private.finish_signed_email(p_token text,p_receipt uuid,p_state text,p_provider text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 if p_state not in ('accepted','failed','unknown','blocked') or (p_state='accepted' and (p_provider is null or length(p_provider)>200)) then return false; end if;
 update crm_qa_private.signed_delivery_outbox set state=p_state,provider_id=p_provider,updated_at=clock_timestamp()
 where receipt_id=p_receipt and channel='email' and state='processing' and (p_state<>'accepted' or pdf_base64 is not null);
 return found;
end $$;
revoke all on function crm_qa_private.claim_signed_email(text),crm_qa_private.archive_signed_email(text,uuid,text,text),crm_qa_private.finish_signed_email(text,uuid,text,text) from public,anon,authenticated,service_role;
grant usage on schema crm_qa_private to service_role;
grant execute on function crm_qa_private.claim_signed_email(text),crm_qa_private.archive_signed_email(text,uuid,text,text),crm_qa_private.finish_signed_email(text,uuid,text,text) to service_role;
create function public.crm_qa_claim_signed_email(p_token text) returns jsonb language sql security invoker set search_path='' as $$ select crm_qa_private.claim_signed_email(p_token) $$;
create function public.crm_qa_archive_signed_email(p_token text,p_receipt uuid,p_pdf text,p_hash text) returns boolean language sql security invoker set search_path='' as $$ select crm_qa_private.archive_signed_email(p_token,p_receipt,p_pdf,p_hash) $$;
create function public.crm_qa_finish_signed_email(p_token text,p_receipt uuid,p_state text,p_provider text) returns boolean language sql security invoker set search_path='' as $$ select crm_qa_private.finish_signed_email(p_token,p_receipt,p_state,p_provider) $$;
revoke all on function public.crm_qa_claim_signed_email(text),public.crm_qa_archive_signed_email(text,uuid,text,text),public.crm_qa_finish_signed_email(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_claim_signed_email(text),public.crm_qa_archive_signed_email(text,uuid,text,text),public.crm_qa_finish_signed_email(text,uuid,text,text) to service_role;
commit;
