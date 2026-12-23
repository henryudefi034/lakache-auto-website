do $$ begin if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic preview guard required';end if;end $$;
create or replace function crm_qa_private.claim_support(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare job jsonb;
begin
 if not crm_qa_private.support_worker_authorized(p_token) then raise exception 'Unavailable' using errcode='42501';end if;
 -- An interrupted delivery must be reconciled by staff, not silently retried.
 update crm_qa_private.support_requests set notification_state='unknown',notification_updated_at=clock_timestamp() where notification_state='processing' and notification_updated_at<now()-interval '5 minutes';
 update crm_qa_private.support_requests r set notification_state='failed',notification_updated_at=clock_timestamp()
 where r.notification_state='queued' and coalesce(crm_qa_private.representative_for_reference(r.access_reference)->>'email','')<>'sales@lakacheautos.com';
 with candidate as (select r.id from crm_qa_private.support_requests r join public.crm_qa_recipient_quotes q using(access_reference)
 where r.notification_state='queued' and crm_qa_private.representative_for_reference(r.access_reference)->>'email'='sales@lakacheautos.com'
 order by r.created_at limit 1 for update of r skip locked)
 update crm_qa_private.support_requests r set notification_state='processing',notification_updated_at=clock_timestamp()
 from candidate c,public.crm_qa_recipient_quotes q where c.id=r.id and q.access_reference=r.access_reference
 returning jsonb_build_object('id',r.id,'quote_number',q.quote_number,'kind',r.kind,'to','sales@lakacheautos.com') into job;
 return job;
end $$;
