-- Preview only. Keep sending disabled until the Meta utility template is approved.
begin;
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
alter table crm_qa_private.signed_delivery_config add column whatsapp_enabled boolean not null default false;
create function crm_qa_private.release_qa_whatsapp(p_receipt uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 update crm_qa_private.signed_delivery_outbox w set state='queued',updated_at=clock_timestamp()
 where w.receipt_id=p_receipt and w.channel='whatsapp' and w.state='blocked'
 and exists(select 1 from crm_qa_private.signed_delivery_config c where c.singleton and c.enabled and c.whatsapp_enabled and c.test_whatsapp=w.recipient)
 and exists(select 1 from crm_qa_private.signed_delivery_outbox e where e.receipt_id=w.receipt_id and e.channel='email' and e.state='accepted' and e.provider_id is not null and e.pdf_base64 is not null);
end $$;
revoke all on function crm_qa_private.release_qa_whatsapp(uuid) from public,anon,authenticated,service_role;
create function crm_qa_private.on_qa_email_accepted()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform crm_qa_private.release_qa_whatsapp(new.receipt_id);
 return new;
end $$;
revoke all on function crm_qa_private.on_qa_email_accepted() from public,anon,authenticated,service_role;
create trigger qa_whatsapp_after_email_accept after update of state on crm_qa_private.signed_delivery_outbox
 for each row when (new.channel='email' and new.state='accepted' and old.state is distinct from new.state)
 execute function crm_qa_private.on_qa_email_accepted();
create function crm_qa_private.claim_signed_whatsapp(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v jsonb;
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 with candidate as (
 select w.receipt_id from crm_qa_private.signed_delivery_outbox w
 join public.crm_qa_agreement_signatures s using(receipt_id)
 join public.crm_qa_recipient_quotes q using(access_reference)
 join auth.users u on u.id=q.recipient_id
 where w.channel='whatsapp' and w.state='queued'
 and q.revoked_at is null and lower(u.email)='henryu@lakacheautos.com' and u.email_confirmed_at is not null
 and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
 and exists(select 1 from crm_qa_private.signed_delivery_config c where c.singleton and c.enabled and c.whatsapp_enabled and c.test_whatsapp=w.recipient)
 and exists(select 1 from crm_qa_private.signed_delivery_outbox e where e.receipt_id=w.receipt_id and e.channel='email' and e.state='accepted' and e.provider_id is not null and e.pdf_base64 is not null)
 and not exists(select 1 from public.crm_acquisition_quote_issuances i where i.quote_id=q.quote_id)
 order by w.created_at limit 1 for update of w skip locked
 )
 update crm_qa_private.signed_delivery_outbox w set state='processing',updated_at=clock_timestamp()
 from candidate c where w.receipt_id=c.receipt_id and w.channel='whatsapp'
 returning jsonb_build_object('receipt_id',w.receipt_id,'recipient',w.recipient) into v;
 return v;
end $$;
create function crm_qa_private.finish_signed_whatsapp(p_token text,p_receipt uuid,p_state text,p_provider text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not crm_qa_private.worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501'; end if;
 if p_state not in ('accepted','failed','unknown','blocked') or (p_state='accepted' and (p_provider is null or length(p_provider)>250)) then return false; end if;
 update crm_qa_private.signed_delivery_outbox set state=p_state,provider_id=p_provider,updated_at=clock_timestamp()
 where receipt_id=p_receipt and channel='whatsapp' and state='processing';
 return found;
end $$;
revoke all on function crm_qa_private.claim_signed_whatsapp(text),crm_qa_private.finish_signed_whatsapp(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.claim_signed_whatsapp(text),crm_qa_private.finish_signed_whatsapp(text,uuid,text,text) to service_role;
create function public.crm_qa_claim_signed_whatsapp(p_token text) returns jsonb language sql security invoker set search_path='' as $$ select crm_qa_private.claim_signed_whatsapp(p_token) $$;
create function public.crm_qa_finish_signed_whatsapp(p_token text,p_receipt uuid,p_state text,p_provider text) returns boolean language sql security invoker set search_path='' as $$ select crm_qa_private.finish_signed_whatsapp(p_token,p_receipt,p_state,p_provider) $$;
revoke all on function public.crm_qa_claim_signed_whatsapp(text),public.crm_qa_finish_signed_whatsapp(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_claim_signed_whatsapp(text),public.crm_qa_finish_signed_whatsapp(text,uuid,text,text) to service_role;
commit;
