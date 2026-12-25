-- Preview only. No historic quote, receipt, access grant, email, or WhatsApp row is rewritten.
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic-only deployment guard required'; end if;
end $$;
alter table public.crm_acquisition_quote_drafts add column shipping_method text check (shipping_method in ('shared_container','dedicated_container','roro','custom'));
alter table public.crm_acquisition_quote_drafts alter column shipping_method set default 'shared_container';
-- Preserve NULL for estimates predating this review. Require an actual choice for every new estimate.
alter table public.crm_acquisition_quote_drafts add constraint new_estimate_shipping_method check (shipping_method is not null) not valid;
grant select(shipping_method), insert(shipping_method) on public.crm_acquisition_quote_drafts to authenticated;
alter table public.crm_acquisition_numbered_quotes add column shipping_method text check (shipping_method in ('shared_container','dedicated_container','roro','custom'));
create function public.crm_acquisition_copy_shipping_method() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 select d.shipping_method into new.shipping_method from public.crm_acquisition_quote_drafts d where d.id=new.source_estimate_id;
 if not found then raise exception 'Estimate unavailable' using errcode='22023'; end if;
 return new;
end $$;
revoke all on function public.crm_acquisition_copy_shipping_method() from public,anon,authenticated,service_role;
create trigger numbered_quote_shipping_method before insert on public.crm_acquisition_numbered_quotes for each row execute function public.crm_acquisition_copy_shipping_method();
-- The recipient projection is populated only by the existing privileged synthetic provisioning workflow.
-- Copy the immutable quote method, not an untrusted customer selection. Legacy NULL stays unconfirmed.
alter table public.crm_qa_recipient_quotes add column shipping_method text check (shipping_method in ('shared_container','dedicated_container','roro','custom'));
grant select(shipping_method) on public.crm_qa_recipient_quotes to authenticated;
create function public.crm_qa_copy_shipping_method() returns trigger language plpgsql security invoker set search_path='' as $$
declare q public.crm_acquisition_numbered_quotes%rowtype;
begin
 select * into q from public.crm_acquisition_numbered_quotes where id=new.quote_id;
 if not found or q.shipping_usd is distinct from new.shipping_usd then raise exception 'Shipping quotation mismatch' using errcode='22023'; end if;
 new.shipping_method:=q.shipping_method;
 return new;
end $$;
revoke all on function public.crm_qa_copy_shipping_method() from public,anon,authenticated,service_role;
create trigger qa_quote_shipping_method before insert on public.crm_qa_recipient_quotes for each row execute function public.crm_qa_copy_shipping_method();
comment on column public.crm_acquisition_quote_drafts.shipping_method is 'Staff-selected method. New estimates default to shared container; older estimates remain unconfirmed. Shipping amount remains staff-entered.';
