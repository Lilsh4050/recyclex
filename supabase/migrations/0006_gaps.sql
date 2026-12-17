-- Remaining specification gaps. Additive: no table or row is removed.

alter table technicians add column service_pins text[] not null default '{}'
  check (cardinality(service_pins) <= 100 and (cardinality(service_pins) = 0 or array_to_string(service_pins, ',') ~ '^[0-9]{6}(,[0-9]{6})*$')),
  add column travel_min int not null default 30 check (travel_min between 0 and 180);
alter table job_otps add column done_code text, add column done_attempts int not null default 0, add column done_renewals int not null default 0;
alter table repair_requests add column repair_notes text check (length(repair_notes) <= 1000);
alter table profiles add column deleted_at timestamptz;
alter table deletion_requests add column processed_at timestamptz;
alter table disposals drop constraint disposals_status_check;
alter table disposals add check (status in ('requested','accepted','collection_assigned','pickup_scheduled','collected','handed_over','closed','cancelled'));

-- A closed account can no longer change anything.
create or replace function need_user() returns uuid language plpgsql stable set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Please log in'; end if;
  if exists (select 1 from profiles where id = auth.uid() and deleted_at is not null) then raise exception 'This account has been closed'; end if;
  return auth.uid();
end $$;

-- Administrator powers need a second sign-in step (authenticator app).
create or replace function is_platform_admin() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'aal', '') = 'aal2'
     and exists (select 1 from profiles where id = auth.uid() and role = 'platform_admin' and deleted_at is null)
$$;

-- Keep free text out of the audit trail.
create or replace function audit() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb := to_jsonb(new);
begin
  insert into audit_log (actor, table_name, operation, row_id, details)
  values (auth.uid(), tg_table_name, tg_op, coalesce(j->>'id', j->>'request_id', j->>'user_id'),
    j - array['description','review','reason','full_name','phone','address','locality','pin','name','email','brand','model','service_pins','repair_notes']);
  return new;
end $$;
create trigger audit after update of processed_at on deletion_requests for each row execute function audit();

-- Scheduling: one rule set for suggestions and for assignment ----------------------
create function tech_block(p_tech uuid, p_request uuid, p_during tstzrange) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t technicians; v_pin text; gap interval;
begin
  select * into t from technicians where id = p_tech;
  select pin into v_pin from repair_requests where id = p_request;
  if cardinality(t.service_pins) > 0 and not v_pin = any(t.service_pins) then return 'Technician does not serve this PIN code'; end if;
  if exists (select 1 from technician_time_off where technician_id = p_tech and during && p_during) then
    return 'Technician is marked unavailable at that time'; end if;
  gap := make_interval(mins => t.travel_min);
  if exists (select 1 from technician_assignments where technician_id = p_tech and active and request_id <> p_request and during && p_during) then
    return 'Technician already has a job in this time slot'; end if;
  if exists (select 1 from technician_assignments where technician_id = p_tech and active and request_id <> p_request
             and during && tstzrange(lower(p_during) - gap, upper(p_during) + gap)) then
    return 'Not enough travel time between this and another job'; end if;
  return null;
end $$;

create function tech_fits(p_tech uuid, p_request uuid, p_start timestamptz, p_minutes int) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from technicians t join repair_requests r on r.id = p_request
     cross join lateral (select p_start at time zone 'Asia/Kolkata' as s, (p_start + make_interval(mins => p_minutes)) at time zone 'Asia/Kolkata' as e) x
     where t.id = p_tech and t.active and t.center_id = r.selected_center_id and r.category = any(t.categories)
       and extract(isodow from x.s)::int = any(t.work_days) and x.s::date = x.e::date and x.s::time >= t.work_start and x.e::time <= t.work_end
       and tech_block(t.id, r.id, tstzrange(p_start, p_start + make_interval(mins => p_minutes))) is null)
$$;

create or replace function available_technicians(p_request uuid) returns table (id uuid, name text, jobs_that_day bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, (select count(*) from technician_assignments a where a.technician_id = t.id and a.active
          and (lower(a.during) at time zone 'Asia/Kolkata')::date = (q.starts_at at time zone 'Asia/Kolkata')::date)
    from repair_requests r
    join service_quotations q on q.request_id = r.id and q.status = 'selected'
    join technicians t on t.center_id = r.selected_center_id
   where r.id = p_request and r.selected_center_id = my_center() and is_verified_center(my_center())
     and tech_fits(t.id, r.id, q.starts_at, q.duration_min)
   order by 3, 2
$$;

-- Free times for a confirmed job. Only times are returned, never who is free.
create function suggest_slots(p_request uuid) returns setof timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select slot from repair_requests r
    join service_quotations q on q.request_id = r.id and q.status = 'selected'
   cross join lateral (
     select (d + make_interval(hours => h)) at time zone 'Asia/Kolkata' as slot
       from generate_series(date_trunc('day', now() at time zone 'Asia/Kolkata'), date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '7 days', interval '1 day') d,
            generate_series(7, 20) h) s
   where r.id = p_request and r.status in ('center_selected','technician_assigned')
     and (is_request_customer(r.id) or is_selected_center(r.id))
     and s.slot > now() + interval '2 hours' and s.slot <> q.starts_at
     and exists (select 1 from technicians t where t.center_id = r.selected_center_id and tech_fits(t.id, r.id, s.slot, q.duration_min))
   order by slot limit 4
$$;

create or replace function guard_assignment() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare problem text;
begin
  perform 1 from technicians t join service_centers c on c.id = t.center_id
   where t.id = new.technician_id and t.active and c.status = 'verified' for share of c;
  if not found then raise exception 'Technician not available'; end if;
  perform 1 from technicians where id = new.technician_id for update;
  problem := tech_block(new.technician_id, new.request_id, new.during);
  if problem is not null then raise exception '%', problem; end if;
  return new;
end $$;

create function set_technician_areas(p_tech uuid, p_pins text[], p_travel int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  update technicians set service_pins = p_pins, travel_min = p_travel where id = p_tech and center_id = my_center();
  if not found then raise exception 'Technician not found'; end if;
end $$;

-- Completion code and repair notes ------------------------------------------------
drop function update_job(uuid, request_status, text, numeric);
create function update_job(p_request uuid, p_status request_status, p_otp text default null, p_final_cost numeric default null, p_notes text default null)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests; o job_otps; v_allowed numeric;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not is_assigned_tech(p_request) then raise exception 'Job not found'; end if;
  if not ((r.status = 'technician_assigned' and p_status = 'on_the_way')
       or (r.status = 'on_the_way' and p_status = 'work_started')
       or (r.status = 'work_started' and p_status = 'completed')) then
    raise exception 'Invalid status change'; end if;
  select * into o from job_otps where request_id = p_request;
  if p_status = 'work_started' then
    if o.attempts >= 5 then raise exception 'Too many wrong codes. Ask the customer to create a new code'; end if;
    if o.code is distinct from p_otp then
      update job_otps set attempts = attempts + 1 where request_id = p_request;
      return false;
    end if;
    update job_otps set done_code = lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 1000000)::text, 6, '0'),
      done_attempts = 0 where request_id = p_request;
  end if;
  if p_status = 'completed' then
    if exists (select 1 from cost_approvals where request_id = p_request and status = 'pending') then
      raise exception 'Waiting for the customer to approve the extra cost'; end if;
    select q.repair_cost + q.inspection_charge + coalesce((select sum(extra_amount) from cost_approvals where request_id = p_request and status = 'approved'), 0)
      into v_allowed from service_quotations q where q.request_id = p_request and q.status = 'selected';
    if p_final_cost is null or p_final_cost < 0 then raise exception 'Enter the final cost'; end if;
    if p_final_cost > v_allowed then raise exception 'Final cost is above the approved amount (%)', v_allowed; end if;
    -- Jobs started before completion codes existed have none to check.
    if o.done_code is not null then
      if o.done_attempts >= 5 then raise exception 'Too many wrong codes. Ask the customer to create a new code'; end if;
      if o.done_code is distinct from p_otp then
        update job_otps set done_attempts = done_attempts + 1 where request_id = p_request;
        return false;
      end if;
    end if;
    update repair_requests set final_cost = p_final_cost, repair_notes = nullif(trim(p_notes), '') where id = p_request;
    update technician_assignments set during = tstzrange(lower(during), greatest(least(upper(during), now()), lower(during) + interval '1 minute'))
      where request_id = p_request and active;
  end if;
  perform set_status(p_request, p_status);
  perform notify(r.customer_id, p_request, 'Repair status: ' || replace(p_status::text, '_', ' '));
  perform notify((select owner_id from service_centers where id = r.selected_center_id), p_request, 'Job status: ' || replace(p_status::text, '_', ' '));
  return true;
end $$;

create or replace function regenerate_start_code(p_request uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests; v_code text := lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 1000000)::text, 6, '0');
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() or r.status not in ('technician_assigned','on_the_way','work_started') then
    raise exception 'A new code is not available for this request'; end if;
  if r.status = 'work_started' then
    update job_otps set done_code = v_code, done_attempts = 0, done_renewals = done_renewals + 1 where request_id = p_request and done_renewals < 3;
  else
    update job_otps set code = v_code, attempts = 0, renewals = renewals + 1 where request_id = p_request and renewals < 3;
  end if;
  if not found then raise exception 'No more codes can be created. Please contact the service center'; end if;
end $$;

-- Dashboards -------------------------------------------------------------------------
create function center_request_count() returns bigint language sql stable security definer set search_path = public, pg_temp as
$$ select count(*) from request_broadcasts where center_id = my_center() and is_verified_center(my_center()) $$;

create function request_coverage(p_request uuid) returns bigint language sql stable security definer set search_path = public, pg_temp as
$$ select count(*) from request_broadcasts where request_id = p_request and is_request_customer(p_request) $$;

-- Technician photo and identity for the customer -----------------------------------
drop function my_technician(uuid);
create function my_technician(p_request uuid) returns table (id uuid, name text, phone text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, case when r.status in ('technician_assigned','on_the_way','work_started') then t.phone end
    from repair_requests r
    join technician_assignments a on a.request_id = r.id and a.active
    join technicians t on t.id = a.technician_id
   where r.id = p_request and r.customer_id = auth.uid()
$$;

create function can_manage_avatar(p text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from technicians t where t.id = path_uuid(p) and (t.center_id = my_center() or t.user_id = auth.uid()))
$$;
create function can_see_avatar(p text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select can_manage_avatar(p) or exists (select 1 from technician_assignments a join repair_requests r on r.id = a.request_id
    where a.technician_id = path_uuid(p) and a.active and r.customer_id = auth.uid() and r.status <> 'cancelled')
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg']);
create policy rx_avatar_read on storage.objects for select to authenticated using (bucket_id = 'avatars' and public.can_see_avatar(name));
create policy rx_avatar_add on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and public.can_manage_avatar(name)
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and (select count(*) from storage.objects o where o.bucket_id = 'avatars' and o.name like split_part(objects.name, '/', 1) || '/%') < 10);

-- Sell and recycle: a named collector before the pickup date -------------------------
create or replace function cancel_disposal(p_id uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d disposals;
begin
  perform need_user();
  select * into d from disposals where id = p_id for update;
  if d.id is null or d.customer_id <> auth.uid() or d.status not in ('requested','accepted','collection_assigned','pickup_scheduled') then
    raise exception 'This can no longer be cancelled'; end if;
  update disposals set status = 'cancelled' where id = p_id;
  insert into disposal_events (disposal_id, status) values (p_id, 'cancelled');
  perform notify((select owner_id from service_centers where id = d.center_id), null, 'A ' || d.kind || ' pickup was cancelled');
end $$;

create or replace function advance_disposal(p_id uuid, p_status text, p_note text, p_recycler text, p_authorisation text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d disposals;
begin
  perform need_user();
  select * into d from disposals where id = p_id for update;
  if d.id is null or not handles_disposal(p_id) then raise exception 'Request not found'; end if;
  if not ((d.status = 'accepted' and p_status = 'collection_assigned') or (d.status = 'collection_assigned' and p_status = 'pickup_scheduled')
       or (d.status = 'pickup_scheduled' and p_status = 'collected')
       or (d.status = 'collected' and d.kind = 'recycle' and p_status = 'handed_over')
       or (d.status = 'collected' and d.kind = 'sell' and p_status = 'closed')
       or (d.status = 'handed_over' and p_status = 'closed')) then raise exception 'Invalid status change'; end if;
  if p_status = 'collection_assigned' and coalesce(trim(p_note), '') = '' then raise exception 'Name the person who will collect'; end if;
  if p_status = 'handed_over' and (coalesce(trim(p_recycler), '') = '' or coalesce(trim(p_authorisation), '') = '') then
    raise exception 'Record the recycler name and authorisation number'; end if;
  update disposals set status = p_status where id = p_id;
  insert into disposal_events (disposal_id, status, note, recycler_name, recycler_authorisation) values (p_id, p_status, p_note, p_recycler, p_authorisation);
  perform notify(d.customer_id, null, 'Your ' || d.kind || ' request: ' || replace(p_status, '_', ' '));
end $$;

-- Account deletion: personal details are removed, job and invoice records stay --------
create function process_deletion(p_user uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  perform 1 from deletion_requests where user_id = p_user and processed_at is null for update;
  if not found then raise exception 'No pending deletion request for this user'; end if;
  perform 1 from profiles where id = p_user and role = 'customer' for update;
  if not found then raise exception 'Only customer accounts can be closed here'; end if;
  if exists (select 1 from repair_requests where customer_id = p_user and status not in ('completed','closed','cancelled'))
     or exists (select 1 from disposals where customer_id = p_user and status not in ('closed','cancelled')) then
    raise exception 'This customer still has open requests'; end if;
  update profiles set full_name = 'Deleted user', phone = '', deleted_at = now() where id = p_user;
  delete from addresses where user_id = p_user;
  delete from notifications where user_id = p_user;
  delete from disposal_private where disposal_id in (select id from disposals where customer_id = p_user);
  update disposals set condition = 'Removed' where customer_id = p_user;
  update request_private set contact_name = 'Deleted user', phone = '', email = '', address = '', lat = null, lng = null
   where request_id in (select id from repair_requests where customer_id = p_user);
  update repair_requests set description = 'Removed at the customer''s request', locality = '' where customer_id = p_user;
  update customer_ratings set review = null where customer_id = p_user;
  update complaints set message = 'Removed at the customer''s request', status = 'resolved' where customer_id = p_user;
  update deletion_requests set processed_at = now() where user_id = p_user;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(array[
    'tech_block','tech_fits','suggest_slots','set_technician_areas','update_job','center_request_count','request_coverage','my_technician',
    'can_manage_avatar','can_see_avatar','process_deletion']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(array[
    'suggest_slots','set_technician_areas','update_job','center_request_count','request_coverage','my_technician',
    'can_manage_avatar','can_see_avatar','process_deletion']) loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
