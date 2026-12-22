-- Proposed isolated staff preparation endpoint. Does not issue a quotation.
-- SECURITY INVOKER preserves the existing grants, RLS and immutable snapshot trigger.
create function public.crm_acquisition_prepare_quote(p_source uuid,p_inquiry uuid,p_buyer uuid,p_candidate uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare d public.crm_acquisition_quote_drafts%rowtype;
 existing public.crm_acquisition_numbered_quotes%rowtype;
 current_buyer uuid;
begin
 if auth.uid() is null or not public.crm_acquisition_staff() then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 if p_source is null or p_inquiry is null or p_buyer is null or p_candidate is null then
  raise exception 'Active inquiry, buyer and candidate required' using errcode='22023';
 end if;
 -- Lock the current inquiry and candidate through the preparation transaction.
 select i.buyer_id into current_buyer from public.crm_inquiries i
 where i.id=p_inquiry and i.status not in ('won','lost','closed') for update;
 if current_buyer is distinct from p_buyer then
  raise exception 'Inquiry buyer changed or inquiry is inactive' using errcode='22023';
 end if;
 select * into d from public.crm_acquisition_quote_drafts where id=p_source
 and inquiry_id=p_inquiry and candidate_id=p_candidate;
 if not found then raise exception 'Estimate unavailable for this inquiry and candidate' using errcode='22023';end if;
 perform 1 from public.crm_acquisition_candidates c where c.id=p_candidate and c.inquiry_id=p_inquiry
 and c.vehicle=d.vehicle and c.vin=d.vin for update;
 if not found then raise exception 'Candidate changed' using errcode='22023';end if;
 select * into existing from public.crm_acquisition_numbered_quotes where source_estimate_id=p_source;
 if found then
  if existing.buyer_id is distinct from p_buyer or existing.inquiry_id is distinct from p_inquiry or existing.candidate_id is distinct from p_candidate then
   raise exception 'Estimate already bound to another scope' using errcode='22023';
  end if;
  return existing.quote_number;
 end if;
 insert into public.crm_acquisition_numbered_quotes(source_estimate_id) values(p_source) returning * into existing;
 if existing.buyer_id is distinct from p_buyer or existing.inquiry_id is distinct from p_inquiry or existing.candidate_id is distinct from p_candidate then
  raise exception 'Quote scope mismatch' using errcode='22023';
 end if;
 return existing.quote_number;
end $$;
revoke all on function public.crm_acquisition_prepare_quote(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.crm_acquisition_prepare_quote(uuid,uuid,uuid,uuid) to authenticated;
