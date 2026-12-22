-- Preview only. Never include in production migrations.
-- Records are non-binding practice acknowledgements, not issuance, signatures, or authorizations.
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create table public.crm_qa_quote_reviews (
 access_reference uuid primary key references public.crm_qa_recipient_quotes(access_reference),
 recorded_at timestamptz not null default clock_timestamp()
);
create table public.crm_qa_agreement_reviews (
 access_reference uuid primary key references public.crm_qa_quote_reviews(access_reference),
 recorded_at timestamptz not null default clock_timestamp(),
 document_version text not null default 'qa-agreement-rehearsal-v1' check(document_version='qa-agreement-rehearsal-v1'),
 document_text text not null default $terms$This is a practice agreement, not a contract.
The quotation is synthetic and not issued. No vehicle is reserved or purchased.
No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds.
Final cancellation and refund terms must be provided in the real agreement before commitment.$terms$ check(document_text=$terms$This is a practice agreement, not a contract.
The quotation is synthetic and not issued. No vehicle is reserved or purchased.
No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds.
Final cancellation and refund terms must be provided in the real agreement before commitment.$terms$)
);
alter table public.crm_qa_quote_reviews enable row level security;
alter table public.crm_qa_agreement_reviews enable row level security;
revoke all on public.crm_qa_quote_reviews,public.crm_qa_agreement_reviews from public,anon,authenticated,service_role;
grant select(access_reference,recorded_at),insert(access_reference) on public.crm_qa_quote_reviews to authenticated;
grant select(access_reference,recorded_at,document_version,document_text),insert(access_reference) on public.crm_qa_agreement_reviews to authenticated;
create policy qa_quote_review_read on public.crm_qa_quote_reviews for select to authenticated
 using (exists (select 1 from public.crm_qa_recipient_quotes q where q.access_reference=crm_qa_quote_reviews.access_reference));
create policy qa_quote_review_insert on public.crm_qa_quote_reviews for insert to authenticated
 with check (exists (select 1 from public.crm_qa_recipient_quotes q where q.access_reference=crm_qa_quote_reviews.access_reference));
create policy qa_agreement_review_read on public.crm_qa_agreement_reviews for select to authenticated
 using (exists (select 1 from public.crm_qa_recipient_quotes q where q.access_reference=crm_qa_agreement_reviews.access_reference));
create policy qa_agreement_review_insert on public.crm_qa_agreement_reviews for insert to authenticated
 with check (exists (select 1 from public.crm_qa_recipient_quotes q where q.access_reference=crm_qa_agreement_reviews.access_reference) and exists (select 1 from public.crm_qa_quote_reviews r where r.access_reference=crm_qa_agreement_reviews.access_reference));
comment on table public.crm_qa_quote_reviews is 'Synthetic receipt of quotation review; no acceptance of an offer.';
comment on table public.crm_qa_agreement_reviews is 'Synthetic receipt of sample agreement review; no contract or electronic signature.';
