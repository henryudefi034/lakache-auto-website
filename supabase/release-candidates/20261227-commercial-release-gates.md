# Commercial release gates — 2026-12-27

Status: draft candidate, not executed, not a production deployment. Do not merge or apply until the isolated database rehearsal passes.

## Existing verified baseline

- Canonical production CRM: crm.lakacheautos.com. Core buyers, inquiries and activities require authenticated CRM membership and AAL2 in the database. Owner verified physical iPhone and desktop after enforcement.
- Legacy entry deployment passed; preserve auth callback handling. Full recovery acceptance remains open.
- Staging only: synthetic invoice $34,200; matched $2,700, outstanding $31,500; 2 receipt PDFs; rejected reports excluded; 12 finance isolation regression tests passed. No live bank or external accounting link.

## Release A — private quotation preparation

Review the candidate SQL in this directory. Rehearse against an isolated database with production-compatible core schema and synthetic users, not the production CRM. Confirm migration can succeed from the expected baseline, fails atomically on incorrect environment/schema, and produces no email or agreement. Verify enrolled owner with active AAL2 session can create a private numbered quote; AAL1, nonmember, revoked/expired session, anonymous and direct write paths are denied. Verify retries do not duplicate quotes, quote numbers/snapshots remain immutable, decimal amounts reconcile, required buyer/inquiry relationships are scoped, and clearing is not included in the Lakache total. Test mobile and desktop authorization and draft UI. Rehearse restoration without deleting legitimate historical records. Keep release candidate unmerged until this evidence exists.

## Release B — customer quotation and agreement

Verify recipient identity and token expiry/replay, access scope, versioned approved quote, acceptance/decline, exact e-signature document version, immutable evidence and private PDF storage. Test delivery only to explicitly approved controlled recipient, with staging labeling. No binding QA agreement or real customer notification. Production approval requires production data schema, verified endpoints, permission and audit checks, desktop and iPhone acceptance. Maintain previous safe dashboard and disable issuance if a gate fails.

## Release C — invoicing and wire reconciliation

Use a verified signed agreement or authorized invoice basis. Preserve immutable numbered invoices and outstanding balances. A customer transfer report or upload is NOT a payment confirmation. Owner checks independently against actual bank credited/cleared transaction (no test transfer). Owner-only AAL2 confirmation must bind amount, currency, invoice, unique bank reference and audit evidence; duplicate/replay, mismatch and pending or rejected reports cannot generate receipts or change confirmed balance. Record partial payments accurately; receipt generation/delivery only after committed verified reconciliation; prevent repeat accounting effects and retry safely. Keep accounting internal, review-only CSV; no live books, automated refund or bank credentials. Test with synthetic evidence in staging and owner controls on mobile and desktop before enabling.

## Launch and rollback

Publish only verified features. Preserve environment separation and the existing three production CRM records. Do not copy QA rows, tokens, documents or staging payment events into production. Document exact deployed revisions, migrations, test evidence, restricted roles, notification settings and rollback target in the master roadmap. Enable by feature gate, and reverse UI/issuance flags if acceptance fails; do not delete financial history or weaken MFA to roll back. No overall launch GO until outstanding gates are assessed by the owner.
