-- Preview only: private, unapproved policy draft. No real issuance, signature, or refund execution.
do $$ begin
 if current_setting('crm.preview_recipient_access', true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create table crm_qa_private.agreement_policy_drafts (
 version text primary key,
 document_text text not null,
 document_sha256 text not null check(document_sha256=encode(extensions.digest(document_text,'sha256'),'hex')),
 created_at timestamptz not null default now(),
 owner_approved boolean not null default false check(not owner_approved),
 counsel_approved boolean not null default false check(not counsel_approved),
 real_issue_enabled boolean not null default false check(not real_issue_enabled),
 proposed_refund_target_business_days integer not null check(proposed_refund_target_business_days between 1 and 5),
 sourcing_collection_enabled boolean not null default false check(not sourcing_collection_enabled),
 automatic_deductions_enabled boolean not null default false check(not automatic_deductions_enabled)
);
alter table crm_qa_private.agreement_policy_drafts enable row level security;
revoke all on crm_qa_private.agreement_policy_drafts from public,anon,authenticated,service_role;
-- Preserve immutable draft revisions; change requires a subsequent migration, never an update.
create function crm_qa_private.prevent_policy_draft_mutation() returns trigger language plpgsql security invoker set search_path='' as $$
begin raise exception 'Draft policy revisions are immutable'; end $$;
revoke all on function crm_qa_private.prevent_policy_draft_mutation() from public,anon,authenticated,service_role;
create trigger agreement_policy_draft_immutable before update or delete on crm_qa_private.agreement_policy_drafts
 for each row execute function crm_qa_private.prevent_policy_draft_mutation();
insert into crm_qa_private.agreement_policy_drafts(version,document_text,document_sha256,proposed_refund_target_business_days)
select 'legal-review-draft-v0.2',body,encode(extensions.digest(body,'sha256'),'hex'),5
from (select $legal_draft$# Lakache Auto — Vehicle acquisition & export service agreement
**DRAFT FOR OWNER AND QUALIFIED LEGAL COUNSEL REVIEW — v0.2, December 22, 2026. NOT APPROVED FOR ISSUE OR SIGNATURE.**

This proposed master agreement applies only to a lawfully authorized transaction identified in an individually issued quotation. Do not use the QA agreement or signature as an actual contract. Obtain advice for California dealer licensing, customer-fund handling and applicable destination consumer law before adoption.

## Customer-facing proposed terms

### 1. Who we are and what you are authorizing
Lakache LLC, doing business as Lakache Auto (legal name, license details and address to be confirmed), and the customer named in your quotation agree to the following services. The quotation and an applicable transaction schedule identify the vehicle/VIN, destination, purchase method, currency, price or maximum bid, charges, payment milestones and agreed services. The schedule expressly identifies whether Lakache is the seller, a permitted intermediary, or an export service provider; no unlicensed service is authorized. You must be eligible for the transaction and provide accurate information and authority to act. 

### 2. Vehicle selection and availability
Recommendations are not reservations, guarantees or offers to purchase. An issued quotation identifies its expiration (normally 48 hours from issue, subject to vehicle availability), and any conditions. Seller availability, auction results, actual condition, inspection scope, title and export eligibility must be checked before commitment. We will disclose known material defects and material changes and obtain your renewed approval before committing on materially different terms. Images and features describe the selected vehicle only to the extent verified. Inspection reports and history reports have limitations; this does not excuse misrepresentation or duties imposed by law. No warranty is disclaimed where prohibited; any lawful warranty or as-is disclosure belongs in the separately applicable vehicle-sale documents.

### 3. Price, charges and payment timing
Your numbered quotation separates the vehicle price or approved maximum bid, seller/auction charges, Lakache service fee, inland transport, ocean shipping, and any other specifically approved expenses. All amounts are USD unless expressly stated otherwise. Any currency conversion is indicative unless expressly fixed in writing. No additional expense or increased bid is authorized without your approval and lawful funding. 
- Before purchase or bidding: when permitted by applicable law, full purchase price or approved maximum bid, applicable seller/auction fees and agreed service fee must be cleared and available before we commit. Where deposit limits, trust account rules or refund requirements apply, those rules override this milestone; use only the legally approved alternate funding process. Where California retail autobroker trust rules apply, purchase money must be deposited directly into the required trust account and disbursed only for lawful permitted purposes. Any deposit limit or refund requirement takes priority. No bid or purchase until the required funds are lawfully available. 
- Before inland transport: approved inland transport costs must be cleared.
- Before ocean shipping: approved freight and other allocated shipping costs must be cleared.
- No credit or installment loan is offered by this staged payment arrangement. Bank transfers are not verified until reconciled; screenshots or promises do not establish cleared funds. Use only payment instructions verified with Lakache through a trusted channel.
- Any separately agreed, lawfully collected sourcing payment is credited once toward the service fee when verified and allocated. No double charge. We provide a reconciliation of actual amounts, credits and unused funds.

### 4. Auction purchases
You authorize bids only up to your explicitly approved maximum vehicle bid in the transaction schedule, exclusive of separately disclosed fees. Auction awards depend on auction terms, seller approval and availability. We will not exceed the bid limit without fresh approval and sufficient lawful cleared funding. Before bidding you will receive the applicable seller/auction conditions and material restrictions, including when bids become binding. A winning bid can require prompt payment and can expose the purchaser to actual seller-imposed costs if canceled. An unsuccessful bid is not a vehicle purchase. We will not substitute a vehicle or roll unused funds into another purchase without your specific authorization. We will account for the actual purchase price, charges and remaining funds.

### 5. Service scope and destination responsibilities
Only services itemized in the quotation are included. We will use reasonable care in handling agreed sourcing, coordination, acquisition and export services; independent transporters and carriers perform their own services. Destination customs, import duties, local taxes, terminal and clearing charges are arranged and paid separately by the customer through an independent clearing agent unless expressly included in a lawful written amendment. Local delivery is not included unless separately agreed. The customer must provide necessary documents and cooperate with lawful export/import requirements. Lakache will provide available shipment information and agreed documents.

### 6. Cancellation and refunds — plain-language policy
You may request cancellation in writing through your quoted representative or designated support address. We will record the time received, acknowledge the request, stop new avoidable commitments, and determine what can be canceled. Do not assume a bid or completed purchase can be reversed by submitting a request. Mandatory rights to cancellation and refund take priority over every provision below. Where the transaction is subject to California Vehicle Code §11736(i), the customer must receive the required full refund when the vehicle ordered through the autobroker is not obtained or the contracted service is not provided, as applicable. No deduction under this table overrides that obligation. Other mandatory full-refund circumstances are likewise controlling.

| Stage | Proposed treatment, only to the extent permitted by law |
|---|---|
| Before work begins and before an external commitment | Return unused funds; no unearned service charge. |
| After authorized sourcing work but before a bid or purchase | Refund unused vehicle/transport/shipping money; deduct only an expressly agreed, lawfully earned sourcing charge and previously authorized, documented non-recoverable third-party costs. Any sourcing payment already credited must not be charged twice. |
| Unsuccessful bid or seller declines | No vehicle purchase amount is earned by Lakache; release unused funds promptly subject to lawful settlement requirements. Deduct only lawfully earned agreed service work and actual authorized non-recoverable charges, if applicable. No automatic forfeiture. |
| Bid pending | Seek withdrawal when allowed; explain status and any seller restrictions; reconcile as soon as exposure is known. Do not withhold funds contrary to mandatory refund rights. |
| Award or purchase committed | Seek seller cancellation where feasible, but cancellation may be unavailable. Actual documented, authorized, non-recoverable costs or other lawful net losses may be chargeable, subject to mitigation, statutory rights and the applicable schedule. If the sale remains in force, account for vehicle ownership, delivery, or agreed disposition rather than retaining both the vehicle and its full price without lawful justification. |
| Transport or shipment booked or completed | Return unused sums after accounting for lawfully earned services and documented, unavoidable third-party charges; cancel unperformed services where possible. |
| Lakache cannot perform, materially changes the transaction without approval, or is at fault | Return unearned and unused funds promptly, and preserve all mandatory remedies; no charge for Lakache's own breach or unauthorized commitment. |

No blanket non-refundable fee or automatic penalty applies. Any permitted deduction must be reasonably related to services actually earned or authorized costs actually incurred, net of recoveries, with no double recovery. If cancellation law prohibits a deduction (including applicable protected circumstances), no deduction is made. Refunds are not contingent on signing a waiver of mandatory rights. Lakache will provide an itemized reconciliation and explain any pending external recovery, promptly return undisputed refundable amounts by the original lawful payment method where practicable, and comply with shorter statutory refund deadlines. Proposed operational service target (subject to counsel and owner approval): initiate undisputed refunds within five business days after entitlement and amount are established, never later than applicable law allows; promptly account for later recoveries. Separately identify any bank-imposed charges or conversion differences; no hidden deductions.

### 7. Service fee and credits
The agreed quotation sets the service fee and any lawful earning milestones. The proposed historic schedule is USD 1,000 under 10,000 vehicle price; 1,500 from 10,000 to under 20,000; 2,000 from 20,000 to under 30,000; 2,500 from 30,000 to under 40,000; 3,000 from 40,000 to under 50,000; 3,500 from 50,000 to under 60,000; rises 500 for each additional 10,000 band. The initial budget-based estimate is reconciled against actual purchase price under the approved schedule; disclose and approve any increase before commitment. Suggested sourcing component of up to USD 250, if expressly agreed and permitted, is part of (not in addition to) the service fee. Do not hard-code fees or refund deductions until owner/counsel approves the schedule and earning milestones. Unperformed/unearned service amounts are refundable subject to the law.

### 8. Delays, changes and liability
Auction, carrier, customs, weather and governmental events may affect timing. We will notify you of material delays, use reasonable efforts to mitigate them and discuss options when performance becomes impracticable. This does not waive statutory remedies or allow unauthorized costs. To the extent permitted, Lakache is not responsible for losses caused solely by customer-provided incorrect information or independent third parties outside Lakache's reasonable control and not attributable to its own duties or conduct. No term limits liability for fraud, willful misconduct, gross negligence, personal injury where prohibited, or any non-waivable obligation. Any cap or consequential-loss exclusion must be separately evaluated by counsel, not presumed. Neither party is relieved of accounting or refund duties by delay.

### 9. Questions, complaints and disputes
Contact your assigned Lakache representative to resolve concerns. We will acknowledge complaints, preserve records, and attempt good-faith resolution. No forced arbitration, jurisdiction waiver or exclusive venue is imposed by this draft. Governing law, forum, mandatory consumer disclosures, and complaint procedure to be determined by counsel for each transaction type; mandatory customer protections remain available.

### 10. Electronic records and signatures
Before signing, the customer receives the full agreement and numbered quotation, can review and correct errors, can print/save a copy and may request paper or assistance. Obtain separate affirmative electronic-record consent after disclosing scope, how to withdraw/change contact details, paper-copy options and any fee, and hardware/software needed to access and keep records. Confirm access in a manner demonstrating the customer can open the format used. Signing must be an intentional act by the authorized customer, linked to the exact immutable agreement version and quote revision, with timestamp and evidence of verified identity, consent and signature intent. Provide the executed copy and receipt securely. A signature does not itself establish cleared funds, purchase or bid readiness.

## Release checklist — internal only
- Confirm legal entity, dealer license/endorsement, legal capacity for direct consumer vs wholesale vs agency transactions and export destination obligations. California advance deposit restrictions, trust handling and retail cancellation rights may apply. Do not use a wholesale label to avoid applicable protections.
- Counsel confirms California Vehicle Code sections 11735–11738 and applicable CARS Act rules; applicable Nigerian FCCPA consumer cancellation rights and other destination rules; counsel settles lawful fee earning and refund deadlines, contract disclosures, jurisdiction and insurance/risk transfer.
- Confirm service fee tiers, sourcing fee treatment, cancellation operational targets, owner-approved contact details, tax/title/export obligations and exact payment handling process.
- Use separate transaction schedules and applicable statutory notices; no generic terms overriding mandatory rights. No real issuance, payment collection, bidding or binding signature until approval.
- Immutable approved versions, quote validity, access and expiry enforcement, verified signer/authority, explicit electronic consent, signature intent, atomic receipt, revocation handling, audit record, signed PDF and secure delivery; test access isolation, retry/idempotency, expiry, mobile accessibility, refunds and ledger reconciliation. Preserve QA sample terms unchanged.
- Real email receipt requires approved template, recipient and secure access; SMS OTP requires provider configuration. Do not share secrets or payment instructions with support messages.

Primary legal review starting points: California DMV Autobroker Endorsement and Car Buyer's Bill of Rights / CARS Act guidance (dmv.ca.gov); California Vehicle Code §§11735–11738 and Civil Code §1671 (leginfo.legislature.ca.gov); 15 USC §7001 (uscode.house.gov); Nigeria Federal Competition and Consumer Protection Act 2018, consumer cancellation provisions and FCCPC guidance (fccpc.gov.ng). Counsel must confirm applicability, current law and implementation.

**Revision v0.2:** expressly identifies the applicable California retail autobroker full-refund and trust-account overrides; generic cost-based deductions may not override mandatory rights. All earlier protections retained. The final approved transaction-specific agreement must include required statutory notices and counsel-approved terms.

**Approval status:** owner approval pending; counsel approval pending; production activation prohibited.$legal_draft$::text as body) d;
-- Pure QA arithmetic, deliberately not a refund authorization or legal determination.
-- A caller supplies synthetic stage and hypothetical full-refund requirement; no deductions are computed.
create function crm_qa_private.preview_refund_policy(
 p_stage text,p_cleared_usd numeric,p_prior_refunds_usd numeric,p_mandatory_full_refund boolean
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare remaining numeric; outcome text; indicative numeric;
begin
 if p_stage is null or p_stage not in ('before_work','sourcing','bid_lost','bid_pending','award_committed','transport_shipping','lakache_nonperformance')
   or p_cleared_usd is null or p_prior_refunds_usd is null
   or p_cleared_usd::text in ('NaN','Infinity','-Infinity') or p_prior_refunds_usd::text in ('NaN','Infinity','-Infinity')
   or p_cleared_usd<0 or p_prior_refunds_usd<0 or p_prior_refunds_usd>p_cleared_usd
   or p_cleared_usd<>round(p_cleared_usd,2) or p_prior_refunds_usd<>round(p_prior_refunds_usd,2)
   or p_cleared_usd>1000000000 then
  raise exception 'Invalid synthetic refund inputs' using errcode='22023';
 end if;
 remaining=p_cleared_usd-p_prior_refunds_usd;
 if p_mandatory_full_refund is true then
  outcome='full_refund_override'; indicative=remaining;
 elsif p_mandatory_full_refund is null then
  outcome='legal_review_required'; indicative=null;
 elsif p_stage='before_work' then
  outcome='full_unused_funds_preview'; indicative=remaining;
 else
  outcome='manual_review_required'; indicative=null;
 end if;
 return jsonb_build_object('mode','synthetic_nonbinding','policy_version','legal-review-draft-v0.2',
  'unrefunded_cleared_usd',remaining,'indicative_refund_usd',indicative,'automatic_deduction_usd',0,
  'decision',outcome,'refund_authorized',false,'real_issue_enabled',false);
end $$;
revoke all on function crm_qa_private.preview_refund_policy(text,numeric,numeric,boolean) from public,anon,authenticated,service_role;
