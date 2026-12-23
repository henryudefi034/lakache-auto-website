-- Dedicated synthetic preview only. No customer/anonymous table privileges.
do $$ begin if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic preview guard required';end if;end $$;
create table crm_qa_private.support_requests(
 id uuid primary key default gen_random_uuid(),
 request_key uuid not null,
 access_reference uuid not null references public.crm_qa_recipient_quotes(access_reference),
 recipient_id uuid not null,
 assigned_staff uuid not null,
 kind text not null check(kind in ('email_support','question','video_walkthrough')),
 subject text not null check(length(subject) between 1 and 160 and subject !~ '[[:cntrl:]]'),
 message text not null check(length(message) between 1 and 2000),
 status text not null default 'open' check(status in ('open','in_progress','resolved')),
 notification_state text not null default 'queued' check(notification_state in ('queued','processing','accepted','failed','unknown')),
 provider_id text check(length(provider_id)<=200),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 status_updated_by uuid,
 notification_updated_at timestamptz not null default now(),
 unique(recipient_id,request_key)
);
alter table crm_qa_private.support_requests enable row level security;
revoke all on crm_qa_private.support_requests from public,anon,authenticated,service_role;
create index qa_support_reference on crm_qa_private.support_requests(access_reference);
create index qa_support_rate on crm_qa_private.support_requests(recipient_id,created_at);
create index qa_support_queue on crm_qa_private.support_requests(created_at) where notification_state='queued';
-- Only the authenticated recipient of a currently available synthetic quote may submit.
create function crm_qa_private.submit_support(p_reference uuid,p_key uuid,p_kind text,p_subject text,p_message text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); staff uuid; existing crm_qa_private.support_requests%rowtype; rid uuid;
begin
 if uid is null or coalesce(auth.jwt()->>'is_anonymous','true')<>'false' or p_key is null
 or p_kind is null or p_kind not in ('email_support','question','video_walkthrough')
 or p_subject is null or length(btrim(p_subject)) not between 1 and 160 or p_subject ~ '[[:cntrl:]]'
 or p_message is null or length(btrim(p_message)) not between 1 and 2000 then raise exception 'Invalid support request' using errcode='22023';end if;
 select i.assigned_to into staff from public.crm_qa_recipient_quotes q
 join public.crm_acquisition_numbered_quotes n on n.id=q.quote_id join public.crm_inquiries i on i.id=n.inquiry_id
 join auth.users u on u.id=q.recipient_id
 where q.access_reference=p_reference and q.recipient_id=uid and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
 and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
 and q.vehicle like '%QA ONLY%' and q.revoked_at is null and q.access_expires_at>now()
 and crm_qa_private.representative_for_reference(p_reference)->>'email'='sales@lakacheautos.com';
 if staff is null then raise exception 'Support request unavailable' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,43172));
 select * into existing from crm_qa_private.support_requests where recipient_id=uid and request_key=p_key;
 if found then
  if existing.access_reference<>p_reference or existing.kind<>p_kind or existing.subject<>btrim(p_subject) or existing.message<>btrim(p_message) then raise exception 'Request key conflict' using errcode='22023';end if;
  return jsonb_build_object('id',existing.id,'status','recorded');
 end if;
 if (select count(*) from crm_qa_private.support_requests where recipient_id=uid and created_at>now()-interval '15 minutes')>=5
 or (select count(*) from crm_qa_private.support_requests where recipient_id=uid and created_at>now()-interval '24 hours')>=20 then raise exception 'Too many requests' using errcode='P0001';end if;
 insert into crm_qa_private.support_requests(request_key,access_reference,recipient_id,assigned_staff,kind,subject,message)
 values(p_key,p_reference,uid,staff,p_kind,btrim(p_subject),btrim(p_message)) returning id into rid;
 return jsonb_build_object('id',rid,'status','recorded');
end $$;
-- Staff inbox is scoped to the current assigned staff, with MFA and active-user checks.
create function crm_qa_private.support_staff_allowed() returns boolean language sql stable security invoker set search_path='' as $$
 select public.crm_acquisition_staff() and coalesce(auth.jwt()->>'is_anonymous'='false',false) and exists(select 1 from auth.users u where u.id=auth.uid() and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now()))
$$;
create function crm_qa_private.list_support() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not crm_qa_private.support_staff_allowed() then raise exception 'MFA staff access required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result from (
 select r.id,r.kind,r.subject,r.message,r.status,r.notification_state,r.created_at,r.updated_at,q.quote_number,q.vehicle,
 case when u.email_confirmed_at is not null then u.email else null end customer_email,
 case when u.phone_confirmed_at is not null then u.phone else null end customer_phone
 from crm_qa_private.support_requests r join public.crm_qa_recipient_quotes q using(access_reference)
 join public.crm_acquisition_numbered_quotes n on n.id=q.quote_id join public.crm_inquiries i on i.id=n.inquiry_id
 join auth.users u on u.id=r.recipient_id
 where i.assigned_to=auth.uid() and q.vehicle like '%QA ONLY%' and not exists(select 1 from public.crm_acquisition_quote_issuances z where z.quote_id=q.quote_id)
 order by (r.status='resolved'),r.created_at desc limit 100) x;
 return result;
end $$;
create function crm_qa_private.update_support_status(p_id uuid,p_status text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not crm_qa_private.support_staff_allowed() then raise exception 'MFA staff access required' using errcode='42501';end if;
 if p_status is null or p_status not in ('open','in_progress','resolved') then return false;end if;
 update crm_qa_private.support_requests r set status=p_status,updated_at=clock_timestamp(),status_updated_by=auth.uid()
 from public.crm_qa_recipient_quotes q join public.crm_acquisition_numbered_quotes n on n.id=q.quote_id join public.crm_inquiries i on i.id=n.inquiry_id
 where r.id=p_id and q.access_reference=r.access_reference and i.assigned_to=auth.uid() and q.vehicle like '%QA ONLY%'
 and not exists(select 1 from public.crm_acquisition_quote_issuances z where z.quote_id=q.quote_id);
 return found;
end $$;
-- Public API wrappers are security invoker; all authorization lives in private functions.
create function public.crm_qa_submit_support(p_reference uuid,p_key uuid,p_kind text,p_subject text,p_message text) returns jsonb language sql security invoker set search_path='' as $$select crm_qa_private.submit_support(p_reference,p_key,p_kind,p_subject,p_message)$$;
create function public.crm_qa_list_support() returns jsonb language sql stable security invoker set search_path='' as $$select crm_qa_private.list_support()$$;
create function public.crm_qa_update_support_status(p_id uuid,p_status text) returns boolean language sql security invoker set search_path='' as $$select crm_qa_private.update_support_status(p_id,p_status)$$;
revoke all on function crm_qa_private.support_staff_allowed(),crm_qa_private.submit_support(uuid,uuid,text,text,text),crm_qa_private.list_support(),crm_qa_private.update_support_status(uuid,text),public.crm_qa_submit_support(uuid,uuid,text,text,text),public.crm_qa_list_support(),public.crm_qa_update_support_status(uuid,text) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.submit_support(uuid,uuid,text,text,text),crm_qa_private.list_support(),crm_qa_private.update_support_status(uuid,text),public.crm_qa_submit_support(uuid,uuid,text,text,text),public.crm_qa_list_support(),public.crm_qa_update_support_status(uuid,text) to authenticated;
-- Dedicated worker credential; never expose the token or customer message to the email provider.
select vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'crm_qa_support_worker_token');
create function crm_qa_private.support_worker_authorized(p_token text) returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(length(p_token)=72 and exists(select 1 from vault.decrypted_secrets where name='crm_qa_support_worker_token' and decrypted_secret=p_token),false)
$$;
create function crm_qa_private.claim_support(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare job jsonb;
begin
 if not crm_qa_private.support_worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501';end if;
 -- An interrupted delivery must be reconciled by staff, not silently retried.
 update crm_qa_private.support_requests set notification_state='unknown',notification_updated_at=clock_timestamp() where notification_state='processing' and notification_updated_at<now()-interval '5 minutes';
 with candidate as (select r.id from crm_qa_private.support_requests r join public.crm_qa_recipient_quotes q using(access_reference)
 where r.notification_state='queued' and crm_qa_private.representative_for_reference(r.access_reference)->>'email'='sales@lakacheautos.com'
 order by r.created_at limit 1 for update of r skip locked)
 update crm_qa_private.support_requests r set notification_state='processing',notification_updated_at=clock_timestamp()
 from candidate c,public.crm_qa_recipient_quotes q where c.id=r.id and q.access_reference=r.access_reference
 returning jsonb_build_object('id',r.id,'quote_number',q.quote_number,'kind',r.kind,'to','sales@lakacheautos.com') into job;
 return job;
end $$;
create function crm_qa_private.finish_support(p_token text,p_id uuid,p_state text,p_provider text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not crm_qa_private.support_worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501';end if;
 if p_state is null or p_state not in ('accepted','failed','unknown') or (p_state='accepted' and (p_provider is null or length(p_provider) not between 1 and 200)) then return false;end if;
 update crm_qa_private.support_requests set notification_state=p_state,provider_id=case when p_state='accepted' then p_provider end,notification_updated_at=clock_timestamp() where id=p_id and notification_state='processing';return found;
end $$;
create function public.crm_qa_claim_support(p_token text) returns jsonb language sql security invoker set search_path='' as $$ select crm_qa_private.claim_support(p_token) $$;
create function public.crm_qa_finish_support(p_token text,p_id uuid,p_state text,p_provider text) returns boolean language sql security invoker set search_path='' as $$ select crm_qa_private.finish_support(p_token,p_id,p_state,p_provider) $$;
revoke all on function crm_qa_private.support_worker_authorized(text),crm_qa_private.claim_support(text),crm_qa_private.finish_support(text,uuid,text,text),public.crm_qa_claim_support(text),public.crm_qa_finish_support(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.claim_support(text),crm_qa_private.finish_support(text,uuid,text,text),public.crm_qa_claim_support(text),public.crm_qa_finish_support(text,uuid,text,text) to service_role;
