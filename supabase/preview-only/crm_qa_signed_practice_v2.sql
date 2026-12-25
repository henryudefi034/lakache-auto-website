-- Synthetic preview only. Existing v1 receipts and archived PDFs are not rewritten.
do $$ begin if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic-only deployment guard required';end if;end $$;
alter table public.crm_qa_agreement_reviews drop constraint crm_qa_agreement_reviews_document_text_check, drop constraint crm_qa_agreement_reviews_document_version_check;
alter table public.crm_qa_agreement_reviews add constraint qa_review_version_text check ((document_version='qa-agreement-rehearsal-v1' and document_text=$legacy$This is a practice agreement, not a contract.
The quotation is synthetic and not issued. No vehicle is reserved or purchased.
No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds.
Final cancellation and refund terms must be provided in the real agreement before commitment.$legacy$) or (document_version='qa-agreement-rehearsal-v2' and document_text=$v2$1. Parties & Scope of Service
This is a practice agreement, not a contract. Lakache Auto and QA Test Customer are participating in a synthetic vehicle acquisition and export rehearsal only.

2. Vehicle Specification & Approved Bid Limit
The quotation is synthetic and not issued. No vehicle is reserved or purchased. The vehicle price and costs shown are practice figures, not authority to buy or bid.

3. Payment Stages & Cleared USD Wire Policy
No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds. Payment stages are illustrations only.

4. Ocean Shipping & Transportation
Container shipping is the standard. The shipping method and amount shown are staff-prepared practice figures. Customers cannot select or change shipping here. Any real material changes must be communicated before proceeding. No shipping is booked.

5. Cancellation, Failed Bid & Refund Schedule
Final cancellation and refund terms must be provided in the real agreement before commitment. No cancellation fee or refund is payable in this rehearsal.

6. Import Eligibility & Age-Limit Compliance
Destination vehicle eligibility and import obligations must be reviewed before a real purchase. No eligibility determination is made by this rehearsal.

7. Export Title, Bill of Lading & Destination Port Charges
No export or shipping documents exist for this rehearsal. Destination customs, duties, clearing and port charges are excluded from the quoted practice costs.

8. Governing Law, Disputes & Electronic Notice
The real governing law, dispute and notice provisions require approval. This rehearsal creates no legal obligations.

9. Electronic Signature & Acknowledgment
Typing QA Test Customer and confirming records a test signature and receipt for this exact practice text. It is not a real signature, binding acceptance, purchase or payment authorization.$v2$));
-- Existing RLS and scoped read remain. Allow an explicit version, never the text or signature timestamp.
grant insert(document_version) on public.crm_qa_agreement_reviews to authenticated;
create function public.crm_qa_prepare_review_version() returns trigger language plpgsql security invoker set search_path='' as $$
declare method text; extras numeric;
begin
 select q.shipping_method,q.other_usd into method,extras from public.crm_qa_recipient_quotes q where q.access_reference=new.access_reference;
 if not found then raise exception 'Unavailable' using errcode='42501'; end if;
 if method is null then
  if new.document_version is distinct from 'qa-agreement-rehearsal-v1' then raise exception 'Review version mismatch' using errcode='22023';end if;
  new.document_text:=$legacy$This is a practice agreement, not a contract.
The quotation is synthetic and not issued. No vehicle is reserved or purchased.
No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds.
Final cancellation and refund terms must be provided in the real agreement before commitment.$legacy$;
 else
  if new.document_version is distinct from 'qa-agreement-rehearsal-v2' or extras<>0 then raise exception 'Review version or payment allocation mismatch' using errcode='22023';end if;
  new.document_text:=$v2$1. Parties & Scope of Service
This is a practice agreement, not a contract. Lakache Auto and QA Test Customer are participating in a synthetic vehicle acquisition and export rehearsal only.

2. Vehicle Specification & Approved Bid Limit
The quotation is synthetic and not issued. No vehicle is reserved or purchased. The vehicle price and costs shown are practice figures, not authority to buy or bid.

3. Payment Stages & Cleared USD Wire Policy
No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds. Payment stages are illustrations only.

4. Ocean Shipping & Transportation
Container shipping is the standard. The shipping method and amount shown are staff-prepared practice figures. Customers cannot select or change shipping here. Any real material changes must be communicated before proceeding. No shipping is booked.

5. Cancellation, Failed Bid & Refund Schedule
Final cancellation and refund terms must be provided in the real agreement before commitment. No cancellation fee or refund is payable in this rehearsal.

6. Import Eligibility & Age-Limit Compliance
Destination vehicle eligibility and import obligations must be reviewed before a real purchase. No eligibility determination is made by this rehearsal.

7. Export Title, Bill of Lading & Destination Port Charges
No export or shipping documents exist for this rehearsal. Destination customs, duties, clearing and port charges are excluded from the quoted practice costs.

8. Governing Law, Disputes & Electronic Notice
The real governing law, dispute and notice provisions require approval. This rehearsal creates no legal obligations.

9. Electronic Signature & Acknowledgment
Typing QA Test Customer and confirming records a test signature and receipt for this exact practice text. It is not a real signature, binding acceptance, purchase or payment authorization.$v2$;
 end if;
 return new;
end $$;
revoke all on function public.crm_qa_prepare_review_version() from public,anon,authenticated,service_role;
create trigger qa_prepare_review_version before insert on public.crm_qa_agreement_reviews for each row execute function public.crm_qa_prepare_review_version();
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
 and lower(u.email)='henryu@lakacheautos.com'
 and not exists(select 1 from public.crm_acquisition_quote_issuances i where i.quote_id=q.quote_id);
 if not found then return; end if;
 if v.document_version='qa-agreement-rehearsal-v2' then
  payload=(to_jsonb(v)-'email')||jsonb_build_object('customer_email',lower(v.email));
 else
  payload=to_jsonb(v)-'email'-'shipping_method';
 end if;
 insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot)
 values(v.receipt_id,'email',lower(v.email),payload) on conflict do nothing;
 if c.test_whatsapp is not null then
  insert into crm_qa_private.signed_delivery_outbox(receipt_id,channel,recipient,snapshot,state)
  values(v.receipt_id,'whatsapp',c.test_whatsapp,payload,'blocked') on conflict do nothing;
 end if;
end $$;
revoke all on function crm_qa_private.enqueue_signed_delivery(uuid) from public,anon,authenticated,service_role;
