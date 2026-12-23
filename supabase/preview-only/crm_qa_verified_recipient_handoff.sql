-- Synthetic preview only. Verify the operator-entered email against the already authorized recipient.
-- No identity discovery, grants, messages, production issuance, or write access.
begin;
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
create function crm_qa_private.verified_recipient_handoff(p_quote uuid,p_email text)
returns table(access_reference uuid,access_expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.crm_acquisition_staff(),false)
    or auth.jwt()->>'is_anonymous' is distinct from 'false' then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 if p_email is null or length(p_email)>254 or btrim(p_email)='' then return; end if;
 return query
 select h.access_reference,h.access_expires_at
 from crm_qa_private.verified_handoff(p_quote) h
 join public.crm_qa_recipient_quotes r on r.access_reference=h.access_reference
 join auth.users u on u.id=r.recipient_id
 where lower(u.email)=lower(btrim(p_email))
 and u.email_confirmed_at is not null and u.is_anonymous is false
 and (u.banned_until is null or u.banned_until<=now());
end $$;
revoke all on function crm_qa_private.verified_recipient_handoff(uuid,text) from public,anon,authenticated,service_role;
grant execute on function crm_qa_private.verified_recipient_handoff(uuid,text) to authenticated;
create function public.crm_qa_verified_recipient_handoff(p_quote uuid,p_email text)
returns table(access_reference uuid,access_expires_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select * from crm_qa_private.verified_recipient_handoff(p_quote,p_email);
$$;
revoke all on function public.crm_qa_verified_recipient_handoff(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.crm_qa_verified_recipient_handoff(uuid,text) to authenticated;
comment on function public.crm_qa_verified_recipient_handoff(uuid,text) is 'Synthetic only: exact existing active projection and confirmed recipient email; no identity disclosure or delivery.';
commit;
