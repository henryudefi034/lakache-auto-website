-- Synthetic preview only. Do not include in production migrations.
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create table public.crm_qa_agreement_signatures (
 access_reference uuid primary key references public.crm_qa_agreement_reviews(access_reference),
 receipt_id uuid not null unique default gen_random_uuid(),
 signer_name text not null check(signer_name='QA Test Customer'),
 confirmed boolean not null check(confirmed is true),
 signed_at timestamptz not null default clock_timestamp()
);
alter table public.crm_qa_agreement_signatures enable row level security;
revoke all on public.crm_qa_agreement_signatures from public,anon,authenticated,service_role;
grant select(access_reference,receipt_id,signer_name,confirmed,signed_at),
 insert(access_reference,signer_name,confirmed) on public.crm_qa_agreement_signatures to authenticated;
create policy qa_signature_read on public.crm_qa_agreement_signatures for select to authenticated
 using (exists (select 1 from public.crm_qa_recipient_quotes q where q.access_reference=crm_qa_agreement_signatures.access_reference));
create policy qa_signature_insert on public.crm_qa_agreement_signatures for insert to authenticated
 with check (exists (select 1 from public.crm_qa_recipient_quotes q where q.access_reference=crm_qa_agreement_signatures.access_reference)
 and exists (select 1 from public.crm_qa_agreement_reviews r where r.access_reference=crm_qa_agreement_signatures.access_reference));
comment on table public.crm_qa_agreement_signatures is 'Immutable synthetic signature rehearsal only. Associated reviewed sample text is retained in crm_qa_agreement_reviews. No binding signature, payment or purchase authorization.';
