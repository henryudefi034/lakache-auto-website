-- QA ONLY: read-only server-verified sharing lookup; never install in production.
begin;
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create schema if not exists crm_qa_private;
revoke all on schema crm_qa_private from public,anon,authenticated,service_role;
grant usage on schema crm_qa_private to authenticated;
create function crm_qa_private.verified_handoff(p_quote uuid)
returns table(access_reference uuid, access_expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.crm_acquisition_staff(),false)
    or auth.jwt()->>'is_anonymous' is distinct from 'false' then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 return query
 select r.access_reference,r.access_expires_at
 from public.crm_qa_recipient_quotes r
 join public.crm_acquisition_numbered_quotes q on q.id=r.quote_id
 join public.crm_acquisition_customer_quote_snapshots s on s.quote_id=q.id
 join public.crm_inquiries i on i.id=q.inquiry_id and i.buyer_id=q.buyer_id
 join public.crm_acquisition_candidates c on c.id=q.candidate_id and c.inquiry_id=i.id
 where q.id=p_quote and q.vehicle like '% — QA ONLY' and q.vin=repeat('0',17)
 and i.status not in ('won','lost','closed') and c.vehicle=q.vehicle and c.vin=q.vin
 and q.other_usd=0 and not exists(select 1 from public.crm_acquisition_quote_issuances x where x.quote_id=q.id)
 and not exists(select 1 from public.crm_acquisition_cancellation_requests x where x.inquiry_id=i.id and x.buyer_id=q.buyer_id)
 and q.source_estimate_id=(select d.id from public.crm_acquisition_quote_drafts d where d.inquiry_id=i.id and d.candidate_id=c.id order by d.created_at desc,d.id desc limit 1)
 and r.revoked_at is null and r.access_expires_at>now()
 and r.quote_number=q.quote_number and r.vehicle=q.vehicle and r.vin=q.vin
 and (r.purchase_usd,r.auction_usd,r.service_usd,r.inland_usd,r.shipping_usd,r.other_usd)
     =(q.purchase_usd,q.auction_usd,q.service_usd,q.inland_usd,q.shipping_usd,q.other_usd)
 and r.photos=s.vehicle_details->'photos'
 and r.mileage is not distinct from (s.vehicle_details->>'mileage')::numeric
 and r.mileage_unit is not distinct from s.vehicle_details->>'mileage_unit'
 and r.title_status is not distinct from s.vehicle_details->>'title_status'
 and r.condition_summary is not distinct from s.vehicle_details->>'condition_summary'
 and r.purchase_method is not distinct from s.vehicle_details->>'purchase_method'
 and r.vehicle_features=s.vehicle_details->'vehicle_features'
 and (select count(*) from public.crm_qa_recipient_quotes a where a.quote_id=q.id and a.revoked_at is null and a.access_expires_at>now())=1;
end $$;
revoke all on function crm_qa_private.verified_handoff(uuid) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.verified_handoff(uuid) to authenticated;
create function public.crm_qa_verified_handoff(p_quote uuid)
returns table(access_reference uuid,access_expires_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select * from crm_qa_private.verified_handoff(p_quote);
$$;
revoke all on function public.crm_qa_verified_handoff(uuid) from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_verified_handoff(uuid) to authenticated;
comment on function public.crm_qa_verified_handoff(uuid) is 'Read-only QA sharing lookup; requires staff MFA and unique existing matching synthetic grant. Never issues a quote or authorizes payment.';
commit;
