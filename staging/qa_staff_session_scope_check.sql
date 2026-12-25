create function crm_qa_private.staff_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.crm_admins a join crm_qa_private.quote_link_roles r using(user_id) join auth.users u on u.id=a.user_id join auth.sessions s on s.user_id=u.id
 where a.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id' and r.link_role in ('sales_rep','sales_manager','owner') and not u.is_anonymous and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
$$;
revoke all on function crm_qa_private.staff_enabled() from public,anon;
grant execute on function crm_qa_private.staff_enabled() to authenticated;
create function public.crm_qa_staff_check() returns jsonb language sql stable security invoker set search_path='' as $$
 select case when not crm_qa_private.staff_enabled() then jsonb_build_object('enabled',false) else
 jsonb_build_object('enabled',true,'uid',auth.uid(),'items',coalesce((select jsonb_agg(jsonb_build_array(q.id,q.buyer_id,q.assigned_to)) from (select id,buyer_id,assigned_to from public.crm_inquiries order by created_at desc limit 500) q),'[]'::jsonb),
 'buyers',coalesce((select jsonb_agg(b.id) from (select id from public.crm_buyers order by created_at desc limit 500) b),'[]'::jsonb)) end
$$;
revoke all on function public.crm_qa_staff_check() from public,anon;
grant execute on function public.crm_qa_staff_check() to authenticated;