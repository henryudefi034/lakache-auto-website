-- Synthetic preview only. Staff assignment remains crm_inquiries.assigned_to.
do $$ begin if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic-only deployment guard required';end if;end $$;
create table crm_qa_private.representative_profiles (
 staff_id uuid primary key references public.crm_admins(user_id) on delete cascade,
 display_name text not null check(length(display_name) between 1 and 60 and display_name=btrim(display_name) and display_name !~ '[[:cntrl:]]'),
 phone text check(phone ~ '^\+[1-9][0-9]{7,14}$'),
 whatsapp text check(whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
 email text check(length(email)<=80 and email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$'),
 approved boolean not null default false,
 updated_at timestamptz not null default now(),
 check(not approved or phone is not null or whatsapp is not null or email is not null)
);
alter table crm_qa_private.representative_profiles enable row level security;
revoke all on crm_qa_private.representative_profiles from public,anon,authenticated,service_role;
-- Internal mapping only. No login email, phone, auth claims or staff ID escapes to customers.
create function crm_qa_private.representative_for_reference(p_reference uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('name',p.display_name,'phone',p.phone,'whatsapp',p.whatsapp,'email',p.email))
 from public.crm_qa_recipient_quotes q join public.crm_acquisition_numbered_quotes n on n.id=q.quote_id
 join public.crm_inquiries i on i.id=n.inquiry_id join crm_qa_private.representative_profiles p on p.staff_id=i.assigned_to
 join public.crm_admins a on a.user_id=p.staff_id join auth.users u on u.id=a.user_id
 where q.access_reference=p_reference and q.vehicle like '%QA ONLY%' and q.revoked_at is null and q.access_expires_at>now()
 and p.approved and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
 and not exists(select 1 from public.crm_acquisition_quote_issuances z where z.quote_id=q.quote_id)
$$;
revoke all on function crm_qa_private.representative_for_reference(uuid) from public,anon,authenticated,service_role;
create function crm_qa_private.customer_representative(p_reference uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select crm_qa_private.representative_for_reference(p_reference)
 where auth.uid() is not null and auth.jwt()->>'is_anonymous'='false'
 and exists(select 1 from public.crm_qa_recipient_quotes q where q.access_reference=p_reference
 and q.recipient_id=auth.uid() and q.revoked_at is null and q.access_expires_at>now())
$$;
revoke all on function crm_qa_private.customer_representative(uuid) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.customer_representative(uuid) to authenticated;
create function public.crm_qa_customer_representative(p_reference uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select crm_qa_private.customer_representative(p_reference) $$;
revoke all on function public.crm_qa_customer_representative(uuid) from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_customer_representative(uuid) to authenticated;
-- MFA-protected representative directory: only approved active staff profiles; no contact details needed for assignment.
create function crm_qa_private.representative_directory() returns table(user_id uuid,display_name text) language sql stable security definer set search_path='' as $$
 select a.user_id,p.display_name from public.crm_admins a join crm_qa_private.representative_profiles p on p.staff_id=a.user_id
 join auth.users u on u.id=a.user_id
 where public.crm_acquisition_staff() and auth.uid() is not null and p.approved and not u.is_anonymous
 and (u.banned_until is null or u.banned_until<=now()) order by p.display_name,a.user_id
$$;
revoke all on function crm_qa_private.representative_directory() from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.representative_directory() to authenticated;
create function public.crm_qa_representative_directory() returns table(user_id uuid,display_name text) language sql stable security invoker set search_path='' as $$ select * from crm_qa_private.representative_directory() $$;
revoke all on function public.crm_qa_representative_directory() from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_representative_directory() to authenticated;
-- Snapshot only NEW v2 outbox rows. Prior signatures, existing PDFs and message state are untouched.
create function crm_qa_private.snapshot_delivery_representative() returns trigger language plpgsql security definer set search_path='' as $$
declare ref uuid; rep jsonb;
begin
 if new.channel in ('email','email_owner') and new.snapshot->>'document_version'='qa-agreement-rehearsal-v2' then
  select access_reference into ref from public.crm_qa_agreement_signatures where receipt_id=new.receipt_id;
  rep=crm_qa_private.representative_for_reference(ref);
  new.snapshot=new.snapshot-'representative';
  if rep is not null then new.snapshot=new.snapshot||jsonb_build_object('representative',rep);end if;
 end if;
 return new;
end $$;
revoke all on function crm_qa_private.snapshot_delivery_representative() from public,anon,authenticated,service_role;
create trigger qa_snapshot_delivery_representative before insert on crm_qa_private.signed_delivery_outbox for each row execute function crm_qa_private.snapshot_delivery_representative();
