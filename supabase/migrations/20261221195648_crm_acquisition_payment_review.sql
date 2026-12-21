-- PROPOSED SQL: disposable CI only, after crm-numbered-quote-proposal.sql.
-- No payment processor, signing provider, refund execution, customer grants or hosted migration.
-- Reserved evidence record: a future controlled workflow must verify identity, document and terms.
create table public.crm_acquisition_agreement_evidence (
 id uuid primary key default gen_random_uuid(),
 quote_id uuid not null unique references public.crm_acquisition_quote_issuances(quote_id) on delete restrict,
 accepted_at timestamptz not null,
 signed_at timestamptz not null check(signed_at>=accepted_at),
 agreement_version text not null check(length(btrim(agreement_version)) between 1 and 200),
 document_sha256 text not null check(document_sha256 ~ '^[a-f0-9]{64}$'),
 private_document_ref text not null check(length(btrim(private_document_ref)) between 1 and 200),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now()
);
comment on table public.crm_acquisition_agreement_evidence is 'Reserved evidence metadata only. No signing or acceptance endpoint; no documents stored here. Future reviewer must validate acceptance within quote expiry and buyer identity.';
alter table public.crm_acquisition_agreement_evidence enable row level security;
revoke all on public.crm_acquisition_agreement_evidence from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_agreement_evidence to authenticated;
create policy agreement_evidence_staff_read on public.crm_acquisition_agreement_evidence for select to authenticated using ((select public.crm_acquisition_staff()));

-- Staff reports a claimed USD receipt; this is NOT reconciliation or funds authorization.
create table public.crm_acquisition_payment_reports (
 id uuid primary key default gen_random_uuid(),
 inquiry_id uuid not null references public.crm_inquiries(id) on delete restrict,
 buyer_id uuid not null references public.crm_buyers(id) on delete restrict,
 agreement_id uuid references public.crm_acquisition_agreement_evidence(id) on delete restrict,
 stage text not null check(stage in ('sourcing','acquisition','inland_transport','export_shipping')),
 amount_usd numeric(15,2) not null check(amount_usd>0),
 internal_reference text not null unique check(internal_reference ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,79}$'),
 reported_by uuid not null default auth.uid() references auth.users(id),
 reported_at timestamptz not null default now(),
 check((stage='sourcing' and agreement_id is null) or (stage<>'sourcing' and agreement_id is not null))
);
comment on table public.crm_acquisition_payment_reports is 'Append-only unverified receipt reports, USD only. Use a sanitized internal reconciliation reference, never bank/card credentials. Reporting does not establish received/cleared funds.';
create index on public.crm_acquisition_payment_reports(inquiry_id,reported_at desc);
create index on public.crm_acquisition_payment_reports(buyer_id);
create index on public.crm_acquisition_payment_reports(agreement_id);
create function public.crm_acquisition_payment_report_bind() returns trigger
language plpgsql security invoker set search_path='' as $$
declare current_buyer uuid; matched boolean;
begin
 if not public.crm_acquisition_staff() or auth.uid() is null then raise exception 'Unavailable' using errcode='42501';end if;
 select i.buyer_id into current_buyer from public.crm_inquiries i
 where i.id=new.inquiry_id and i.buyer_id is not null and i.status not in ('won','lost','closed');
 if current_buyer is null then raise exception 'Active buyer-linked inquiry required' using errcode='22023';end if;
 if new.stage<>'sourcing' then
  select exists(select 1 from public.crm_acquisition_agreement_evidence a
   join public.crm_acquisition_quote_issuances j on j.quote_id=a.quote_id
   join public.crm_acquisition_numbered_quotes q on q.id=j.quote_id
   where a.id=new.agreement_id and q.inquiry_id=new.inquiry_id and q.buyer_id=current_buyer
   and a.accepted_at>=j.issued_at and a.accepted_at<j.expires_at and a.signed_at<=now()) into matched;
  if not matched then raise exception 'Current signed agreement evidence required' using errcode='22023';end if;
 end if;
 if new.stage='sourcing' and new.agreement_id is not null then raise exception 'Sourcing report is pre-agreement' using errcode='22023';end if;
 new.buyer_id:=current_buyer;new.reported_by:=auth.uid();new.reported_at:=now();return new;
end $$;
revoke all on function public.crm_acquisition_payment_report_bind() from public,anon,authenticated,service_role;
create trigger payment_report_bind before insert on public.crm_acquisition_payment_reports
for each row execute function public.crm_acquisition_payment_report_bind();
alter table public.crm_acquisition_payment_reports enable row level security;
revoke all on public.crm_acquisition_payment_reports from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_payment_reports to authenticated;
grant insert(inquiry_id,agreement_id,stage,amount_usd,internal_reference) on public.crm_acquisition_payment_reports to authenticated;
create policy payment_report_staff_read on public.crm_acquisition_payment_reports for select to authenticated using ((select public.crm_acquisition_staff()));
create policy payment_report_staff_insert on public.crm_acquisition_payment_reports for insert to authenticated with check ((select public.crm_acquisition_staff()) and reported_by=(select auth.uid()));

-- Reserved reconciliation decision; NO client write grants, no authorization or payment movement.
create table public.crm_acquisition_payment_reconciliations (
 id uuid primary key default gen_random_uuid(),
 payment_report_id uuid not null unique references public.crm_acquisition_payment_reports(id) on delete restrict,
 decision text not null check(decision in ('verified','rejected')),
 verified_usd numeric(15,2) not null check(verified_usd>=0),
 evidence_reference text not null check(length(btrim(evidence_reference)) between 1 and 200),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 check((decision='verified' and verified_usd>0) or (decision='rejected' and verified_usd=0))
);
comment on table public.crm_acquisition_payment_reconciliations is 'Reserved verified/rejected evidence. Future controlled reviewer must verify ledger, duplicate references, allocations, actual receipt, actor separation and reversals. Never authorizes acquisition by itself.';
alter table public.crm_acquisition_payment_reconciliations enable row level security;
revoke all on public.crm_acquisition_payment_reconciliations from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_payment_reconciliations to authenticated;
create policy payment_reconciliation_staff_read on public.crm_acquisition_payment_reconciliations for select to authenticated using ((select public.crm_acquisition_staff()));

-- Staff intake of cancellation request. Recording is not cancellation of any seller obligation.
create table public.crm_acquisition_cancellation_requests (
 id uuid primary key default gen_random_uuid(),
 inquiry_id uuid not null references public.crm_inquiries(id) on delete restrict,
 buyer_id uuid not null references public.crm_buyers(id) on delete restrict,
 quote_id uuid references public.crm_acquisition_numbered_quotes(id) on delete restrict,
 request_reference text not null unique check(request_reference ~ '^[A-Za-z0-9][A-Za-z0-9_-]{5,79}$'),
 initiated_by text not null check(initiated_by in ('customer','lakache','other')),
 reason text not null check(length(btrim(reason)) between 1 and 1000),
 reported_by uuid not null default auth.uid() references auth.users(id),
 reported_at timestamptz not null default now()
);
create index on public.crm_acquisition_cancellation_requests(inquiry_id,reported_at desc);
create index on public.crm_acquisition_cancellation_requests(buyer_id);
create index on public.crm_acquisition_cancellation_requests(quote_id);
create function public.crm_acquisition_cancellation_report_bind() returns trigger
language plpgsql security invoker set search_path='' as $$
declare current_buyer uuid;
begin
 if not public.crm_acquisition_staff() or auth.uid() is null then raise exception 'Unavailable' using errcode='42501';end if;
 select i.buyer_id into current_buyer from public.crm_inquiries i where i.id=new.inquiry_id;
 if current_buyer is null then raise exception 'Buyer-linked inquiry required' using errcode='22023';end if;
 if new.quote_id is not null and not exists(select 1 from public.crm_acquisition_numbered_quotes q where q.id=new.quote_id and q.inquiry_id=new.inquiry_id and q.buyer_id=current_buyer) then
  raise exception 'Quote does not match current inquiry and buyer' using errcode='22023';
 end if;
 new.buyer_id:=current_buyer;new.reported_by:=auth.uid();new.reported_at:=now();return new;
end $$;
revoke all on function public.crm_acquisition_cancellation_report_bind() from public,anon,authenticated,service_role;
create trigger cancellation_report_bind before insert on public.crm_acquisition_cancellation_requests
for each row execute function public.crm_acquisition_cancellation_report_bind();
alter table public.crm_acquisition_cancellation_requests enable row level security;
revoke all on public.crm_acquisition_cancellation_requests from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_cancellation_requests to authenticated;
grant insert(inquiry_id,quote_id,request_reference,initiated_by,reason) on public.crm_acquisition_cancellation_requests to authenticated;
create policy cancellation_request_staff_read on public.crm_acquisition_cancellation_requests for select to authenticated using ((select public.crm_acquisition_staff()));
create policy cancellation_request_staff_insert on public.crm_acquisition_cancellation_requests for insert to authenticated with check ((select public.crm_acquisition_staff()) and reported_by=(select auth.uid()));

-- Reserved private assessment, not final decision, refund instruction or automatic deduction.
create table public.crm_acquisition_refund_assessments (
 id uuid primary key default gen_random_uuid(),
 cancellation_request_id uuid not null references public.crm_acquisition_cancellation_requests(id) on delete restrict,
 verified_unrefunded_usd numeric(15,2) not null check(verified_unrefunded_usd>=0),
 earned_service_usd numeric(15,2) not null check(earned_service_usd>=0),
 allowable_third_party_usd numeric(15,2) not null check(allowable_third_party_usd>=0),
 proposed_refund_usd numeric(15,2) generated always as (verified_unrefunded_usd-earned_service_usd-allowable_third_party_usd) stored,
 evidence_reference text not null check(length(btrim(evidence_reference)) between 1 and 200),
 assessed_by uuid not null references auth.users(id),
 assessed_at timestamptz not null default now(),
 check(earned_service_usd+allowable_third_party_usd<=verified_unrefunded_usd)
);
create index on public.crm_acquisition_refund_assessments(cancellation_request_id,assessed_at desc);
comment on table public.crm_acquisition_refund_assessments is 'Reserved for reviewed, evidence-based internal calculations; no automatic entitlement, forfeiture, customer charge or refund. Multiple assessments are historical alternatives, never additive. Future verification must enforce refund rights, documented earnings/costs, prior reimbursements and no duplicate deductions.';
alter table public.crm_acquisition_refund_assessments enable row level security;
revoke all on public.crm_acquisition_refund_assessments from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_refund_assessments to authenticated;
create policy refund_assessment_staff_read on public.crm_acquisition_refund_assessments for select to authenticated using ((select public.crm_acquisition_staff()));
