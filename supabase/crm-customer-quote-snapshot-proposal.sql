-- Staff-only vehicle presentation snapshot, bound to an immutable numbered quote.
-- Saving is NOT issuance, acceptance, payment authorization or approval of terms.
create table public.crm_acquisition_customer_quote_snapshots (
 quote_id uuid primary key references public.crm_acquisition_numbered_quotes(id) on delete restrict,
 vehicle_details jsonb not null check (jsonb_typeof(vehicle_details)='object' and octet_length(vehicle_details::text)<=760000),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now()
);
alter table public.crm_acquisition_customer_quote_snapshots enable row level security;
revoke all on public.crm_acquisition_customer_quote_snapshots from public,anon,authenticated,service_role;
grant select on public.crm_acquisition_customer_quote_snapshots to authenticated;
grant insert(quote_id,vehicle_details) on public.crm_acquisition_customer_quote_snapshots to authenticated;
create policy customer_quote_snapshot_read on public.crm_acquisition_customer_quote_snapshots for select to authenticated using ((select public.crm_acquisition_staff()));
create policy customer_quote_snapshot_insert on public.crm_acquisition_customer_quote_snapshots for insert to authenticated with check ((select public.crm_acquisition_staff()) and reviewed_by=(select auth.uid()));
create function public.crm_acquisition_customer_quote_snapshot_prepare()
returns trigger language plpgsql security invoker set search_path='' as $$
declare q public.crm_acquisition_numbered_quotes%rowtype;
 c public.crm_acquisition_candidates%rowtype;
 current_buyer uuid;
 expected jsonb;
begin
 if auth.uid() is null or not public.crm_acquisition_staff() then
  raise exception 'Unavailable' using errcode='42501';
 end if;
 select * into q from public.crm_acquisition_numbered_quotes where id=new.quote_id;
 if not found then raise exception 'Quote unavailable' using errcode='22023'; end if;
 select i.buyer_id into current_buyer from public.crm_inquiries i
  where i.id=q.inquiry_id and i.status not in ('won','lost','closed') for update;
 if current_buyer is distinct from q.buyer_id then raise exception 'Inquiry changed' using errcode='22023'; end if;
 select * into c from public.crm_acquisition_candidates where id=q.candidate_id and inquiry_id=q.inquiry_id
  and vehicle=q.vehicle and vin=q.vin for update;
 if not found then raise exception 'Candidate changed' using errcode='22023'; end if;
 if exists(select 1 from public.crm_acquisition_quote_issuances where quote_id=q.id) then
  raise exception 'Already issued' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(c.photos) p
  where jsonb_typeof(p)<>'string' or (p #>> '{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' or length(p #>> '{}')>250000) then
  raise exception 'Invalid approved photos' using errcode='22023';
 end if;
 expected:=jsonb_build_object('photos',c.photos,'mileage',c.mileage,'mileage_unit',c.mileage_unit,
  'title_status',c.title_status,'condition_summary',c.condition_summary);
 if new.vehicle_details is distinct from expected then
  raise exception 'Vehicle details changed; reopen preview' using errcode='22023';
 end if;
 new.vehicle_details:=expected;
 new.reviewed_by:=auth.uid();
 new.reviewed_at:=now();
 return new;
end $$;
revoke all on function public.crm_acquisition_customer_quote_snapshot_prepare() from public,anon,authenticated,service_role;
create trigger customer_quote_snapshot_prepare before insert on public.crm_acquisition_customer_quote_snapshots
 for each row execute function public.crm_acquisition_customer_quote_snapshot_prepare();
comment on table public.crm_acquisition_customer_quote_snapshots is 'Immutable internal vehicle presentation review. One per numbered quote. Not an issued quotation or agreement.';
