-- Security hardening. Findings are described in SECURITY_AUDIT.md.

-- F05/F07: bounded money and text. NaN and Infinity compare as larger than any number, so "<=" rejects them.
alter table profiles add check (length(full_name) <= 100 and length(phone) <= 20);
alter table service_centers add check (length(name) <= 120 and length(phone) <= 20 and length(address) <= 500
  and cardinality(service_pins) <= 100 and array_to_string(service_pins, ',') ~ '^[0-9]{6}(,[0-9]{6})*$'
  and length(array_to_string(categories, ',')) <= 500);
alter table technicians add check (length(name) <= 100 and length(phone) <= 20 and length(email) <= 254
  and length(array_to_string(categories, ',')) <= 500);
alter table repair_requests add check (length(category) <= 60 and length(brand) <= 80 and length(coalesce(model, '')) <= 80
  and length(description) <= 2000 and length(locality) <= 120);
alter table repair_requests add check (age_years <= 100);
alter table repair_requests add check (final_cost <= 10000000);
alter table request_private add check (length(contact_name) <= 100 and length(phone) <= 20
  and length(email) <= 254 and length(address) <= 500);
alter table service_quotations add check (repair_cost <= 10000000 and inspection_charge <= 10000000);
alter table service_quotations add check (length(coalesce(warranty, '')) <= 300 and length(coalesce(notes, '')) <= 1000);
alter table cost_approvals add check (extra_amount <= 10000000 and length(reason) <= 500);
alter table customer_ratings add check (length(coalesce(review, '')) <= 2000);

-- F01: an invitation changes an account only when its owner accepts it.
alter table technicians drop constraint technicians_email_key;
alter table technicians add unique (center_id, email);
drop function claim_technician_invite();

create function is_verified_center(c uuid) returns boolean language sql stable security definer as
$$ select exists (select 1 from public.service_centers where id = c and status = 'verified') $$;

create function my_technician_invites() returns table (id uuid, center_name text)
language sql stable security definer as $$
  select t.id, c.name from technicians t
    join service_centers c on c.id = t.center_id and c.status = 'verified'
    join auth.users u on u.id = auth.uid() and u.email_confirmed_at is not null and lower(u.email) = t.email
    join profiles p on p.id = u.id and p.role = 'customer'
   where t.user_id is null and t.active
     and not exists (select 1 from repair_requests r where r.customer_id = auth.uid())
$$;

create function accept_technician_invite(p_tech uuid) returns boolean language plpgsql security definer as $$
begin
  perform need_user();
  perform 1 from profiles where id = auth.uid() for update;
  update technicians set user_id = auth.uid()
   where id = p_tech and user_id is null and id in (select i.id from my_technician_invites() i);
  if not found then raise exception 'Invitation not available'; end if;
  update profiles set role = 'technician' where id = auth.uid();
  return true;
end $$;

-- F04: a center that is no longer verified, and its technicians, lose access.
create or replace function is_broadcast_to_me(r uuid) returns boolean language sql stable security definer as
$$ select exists (select 1 from request_broadcasts where request_id = r and center_id = my_center())
      and is_verified_center(my_center()) $$;

create or replace function is_selected_center(r uuid) returns boolean language sql stable security definer as
$$ select exists (select 1 from repair_requests where id = r and selected_center_id = my_center())
      and is_verified_center(my_center()) $$;

create or replace function is_assigned_tech(r uuid) returns boolean language sql stable security definer as
$$ select exists (select 1 from technician_assignments a join technicians t on t.id = a.technician_id
   join service_centers c on c.id = t.center_id and c.status = 'verified'
   where a.request_id = r and a.active and t.active and t.user_id = auth.uid()) $$;

drop policy read_request on repair_requests;
create policy read_request on repair_requests for select using (
  customer_id = auth.uid()
  or (selected_center_id = my_center() and is_verified_center(my_center()))
  or (selected_center_id is null and status <> 'cancelled' and is_broadcast_to_me(id))
  or is_assigned_tech(id));

create function guard_selection() returns trigger language plpgsql security definer as $$
begin
  if new.selected_center_id is not null and new.selected_center_id is distinct from old.selected_center_id then
    perform 1 from service_centers where id = new.selected_center_id and status = 'verified' for share;
    if not found then raise exception 'This service center is no longer available'; end if;
  end if;
  return new;
end $$;
create trigger guard_selection before update of selected_center_id on repair_requests
  for each row execute function guard_selection();

create function guard_assignment() returns trigger language plpgsql security definer as $$
begin
  perform 1 from technicians t join service_centers c on c.id = t.center_id
   where t.id = new.technician_id and t.active and c.status = 'verified' for share;
  if not found then raise exception 'Technician not available'; end if;
  return new;
end $$;
create trigger guard_assignment before insert on technician_assignments
  for each row execute function guard_assignment();

-- F02: technicians see the accepted quotation only.
drop policy read_quote on service_quotations;
create policy read_quote on service_quotations for select using (
  center_id = my_center() or is_request_customer(request_id)
  or (status = 'selected' and is_assigned_tech(request_id)));

-- F03: customers get a technician's name and, while the job is open, phone. Not the staff record.
drop policy read_technician on technicians;
create policy read_technician on technicians for select using (user_id = auth.uid() or center_id = my_center());

create function my_technician(p_request uuid) returns table (name text, phone text)
language sql stable security definer as $$
  select t.name, case when r.status in ('technician_assigned','on_the_way','work_started') then t.phone end
    from repair_requests r
    join technician_assignments a on a.request_id = r.id and a.active
    join technicians t on t.id = a.technician_id
   where r.id = p_request and r.customer_id = auth.uid()
$$;

-- F09: address and phone are visible to the technician only while the job is open.
drop policy read_private on request_private;
create policy read_private on request_private for select using (
  is_request_customer(request_id)
  or (is_selected_center(request_id)
      and exists (select 1 from repair_requests r where r.id = request_id and r.status <> 'cancelled'))
  or (is_assigned_tech(request_id)
      and exists (select 1 from repair_requests r where r.id = request_id
                  and r.status in ('technician_assigned','on_the_way','work_started'))));

-- F06: at most 5 new requests per customer in 24 hours.
create function limit_requests() returns trigger language plpgsql security definer as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text, 0));
  if (select count(*) from repair_requests
       where customer_id = new.customer_id and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You have reached the daily limit of 5 repair requests';
  end if;
  return new;
end $$;
create trigger limit_requests before insert on repair_requests for each row execute function limit_requests();

-- One extra-cost question at a time.
create unique index one_pending_cost on cost_approvals (request_id) where status = 'pending';

create or replace function request_extra_cost(p_request uuid, p_amount numeric, p_reason text)
returns void language plpgsql security definer as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not is_assigned_tech(p_request) or r.status <> 'work_started' then
    raise exception 'Extra cost can be requested only while work is in progress'; end if;
  insert into cost_approvals (request_id, extra_amount, reason) values (p_request, p_amount, p_reason);
  perform notify(r.customer_id, p_request, 'Please review an extra repair cost');
end $$;

-- F10: the customer can replace a locked start code, up to 3 times.
alter table job_otps add column renewals int not null default 0;

create function regenerate_start_code(p_request uuid) returns void language plpgsql security definer as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() or r.status not in ('technician_assigned','on_the_way') then
    raise exception 'A new code is not available for this request'; end if;
  update job_otps
     set code = lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 1000000)::text, 6, '0'),
         attempts = 0, renewals = renewals + 1
   where request_id = p_request and renewals < 3;
  if not found then raise exception 'No more codes can be created. Please contact the service center'; end if;
end $$;

create or replace function update_job(p_request uuid, p_status request_status, p_otp text default null, p_final_cost numeric default null)
returns boolean language plpgsql security definer as $$
declare r repair_requests; o job_otps; v_allowed numeric;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not is_assigned_tech(p_request) then raise exception 'Job not found'; end if;
  if not ((r.status = 'technician_assigned' and p_status = 'on_the_way')
       or (r.status = 'on_the_way' and p_status = 'work_started')
       or (r.status = 'work_started' and p_status = 'completed')) then
    raise exception 'Invalid status change'; end if;
  if p_status = 'work_started' then
    select * into o from job_otps where request_id = p_request;
    if o.attempts >= 5 then raise exception 'Too many wrong codes. Ask the customer to create a new code'; end if;
    if o.code is distinct from p_otp then
      update job_otps set attempts = attempts + 1 where request_id = p_request;
      return false;
    end if;
  end if;
  if p_status = 'completed' then
    if exists (select 1 from cost_approvals where request_id = p_request and status = 'pending') then
      raise exception 'Waiting for the customer to approve the extra cost'; end if;
    select q.repair_cost + q.inspection_charge + coalesce((select sum(extra_amount) from cost_approvals where request_id = p_request and status = 'approved'), 0)
      into v_allowed from service_quotations q where q.request_id = p_request and q.status = 'selected';
    if p_final_cost is null or p_final_cost < 0 then raise exception 'Enter the final cost'; end if;
    if p_final_cost > v_allowed then raise exception 'Final cost is above the approved amount (%)', v_allowed; end if;
    update repair_requests set final_cost = p_final_cost where id = p_request;
    update technician_assignments set during = tstzrange(lower(during), greatest(least(upper(during), now()), lower(during) + interval '1 minute'))
      where request_id = p_request and active;
  end if;
  perform set_status(p_request, p_status);
  perform notify(r.customer_id, p_request, 'Repair status: ' || replace(p_status::text, '_', ' '));
  perform notify((select owner_id from service_centers where id = r.selected_center_id), p_request, 'Job status: ' || replace(p_status::text, '_', ' '));
  return true;
end $$;

-- Check ownership before anything else, so that errors reveal nothing about other centers.
create or replace function set_technician_active(p_tech uuid, p_active boolean)
returns void language plpgsql security definer as $$
begin
  perform need_user();
  perform 1 from technicians where id = p_tech and center_id = my_center() for update;
  if not found then raise exception 'Technician not found'; end if;
  if not p_active and exists (select 1 from technician_assignments a join repair_requests r on r.id = a.request_id
     where a.technician_id = p_tech and a.active and r.status in ('technician_assigned','on_the_way','work_started')) then
    raise exception 'Reassign this technician''s open jobs first'; end if;
  update technicians set active = p_active where id = p_tech;
end $$;

-- Audit trail that app users cannot write or change. Personal details are left out.
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  table_name text not null,
  operation text not null,
  row_id text,
  details jsonb not null
);
alter table audit_log enable row level security;
revoke all on audit_log from anon, authenticated;
grant select on audit_log to authenticated;
create policy read_audit on audit_log for select using (is_platform_admin());

create function audit() returns trigger language plpgsql security definer as $$
declare j jsonb := to_jsonb(new);
begin
  insert into audit_log (actor, table_name, operation, row_id, details)
  values (auth.uid(), tg_table_name, tg_op, coalesce(j->>'id', j->>'request_id'),
    j - array['description','review','reason','full_name','phone','address','locality','pin','name','email','brand','model','service_pins']);
  return new;
end $$;
create trigger audit after update of status on service_centers for each row execute function audit();
create trigger audit after update of role on profiles for each row execute function audit();
create trigger audit after update of selected_center_id, final_cost on repair_requests for each row execute function audit();
create trigger audit after insert on technician_assignments for each row execute function audit();
create trigger audit after insert or update on cost_approvals for each row execute function audit();

-- Objects added later start with no browser access.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

revoke execute on function is_verified_center(uuid), my_technician_invites(), accept_technician_invite(uuid),
  guard_selection(), guard_assignment(), my_technician(uuid), limit_requests(), regenerate_start_code(uuid), audit()
  from public, anon, authenticated;
grant execute on function is_verified_center(uuid), my_technician_invites(), accept_technician_invite(uuid),
  my_technician(uuid), regenerate_start_code(uuid) to authenticated;

-- F08: pin search_path on every definer function (pg_temp last). Keep this at the end.
do $$
declare f record;
begin
  for f in select oid::regprocedure as sig from pg_proc
           where pronamespace = 'public'::regnamespace and (prosecdef or proname = 'need_user') loop
    execute format('alter function %s set search_path = public, pg_temp', f.sig);
  end loop;
end $$;
