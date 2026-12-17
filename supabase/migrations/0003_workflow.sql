create function need_user() returns uuid language plpgsql stable as $$
begin
  if auth.uid() is null then raise exception 'Please log in'; end if;
  return auth.uid();
end $$;

create function notify(u uuid, r uuid, m text) returns void language sql security definer set search_path = public as
$$ insert into notifications (user_id, request_id, message) select u, r, m where u is not null $$;

create function set_status(r uuid, s request_status) returns void language plpgsql security definer set search_path = public as $$
begin
  update repair_requests set status = s where id = r;
  insert into job_status_history (request_id, status, changed_by) values (r, s, auth.uid());
end $$;

create function register_center(p_name text, p_phone text, p_address text, p_pin text, p_service_pins text[], p_categories text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not exists (select 1 from profiles where id = need_user() and role = 'center_admin') then
    raise exception 'Only a service center account can register a center'; end if;
  insert into service_centers (owner_id, name, phone, address, pin, service_pins, categories)
  values (auth.uid(), p_name, p_phone, p_address, p_pin, p_service_pins, p_categories) returning id into v;
  return v;
end $$;

create function verify_center(p_center uuid, p_status verification_status)
returns void language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  update service_centers set status = p_status where id = p_center returning owner_id into v_owner;
  perform notify(v_owner, null, 'Your service center is now ' || p_status);
end $$;

create function submit_request(p_category text, p_brand text, p_model text, p_age numeric, p_description text,
  p_locality text, p_pin text, p_start timestamptz, p_end timestamptz, p_urgency text,
  p_name text, p_phone text, p_email text, p_address text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; c record;
begin
  if not exists (select 1 from profiles where id = need_user() and role = 'customer') then
    raise exception 'Only customers can raise requests'; end if;
  if p_start <= now() then raise exception 'Choose a future time slot'; end if;
  if length(trim(p_name)) = 0 or length(trim(p_phone)) < 10 or length(trim(p_address)) = 0 then
    raise exception 'Name, phone number and address are required'; end if;
  insert into repair_requests (customer_id, category, brand, model, age_years, description, locality, pin, preferred_start, preferred_end, urgency)
  values (auth.uid(), p_category, p_brand, p_model, p_age, p_description, p_locality, p_pin, p_start, p_end, p_urgency) returning id into v;
  insert into request_private values (v, p_name, p_phone, p_email, p_address);
  insert into job_status_history (request_id, status, changed_by) values (v, 'waiting_quotes', auth.uid());
  for c in select id, owner_id from service_centers
           where status = 'verified' and p_pin = any(service_pins) and p_category = any(categories) loop
    insert into request_broadcasts (request_id, center_id) values (v, c.id);
    perform notify(c.owner_id, v, 'New repair request: ' || p_category);
  end loop;
  return v;
end $$;

create function submit_quotation(p_request uuid, p_cost numeric, p_inspection numeric, p_starts timestamptz,
  p_duration int, p_warranty text, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
declare r repair_requests; v_center uuid := my_center();
begin
  perform need_user();
  if not exists (select 1 from service_centers where id = v_center and status = 'verified') then
    raise exception 'Your center is not verified'; end if;
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not is_broadcast_to_me(p_request) then raise exception 'Request not available'; end if;
  if r.status not in ('waiting_quotes','quotes_received') then raise exception 'Quotations are closed'; end if;
  if p_starts <= now() then raise exception 'Proposed time must be in the future'; end if;
  insert into service_quotations (request_id, center_id, repair_cost, inspection_charge, starts_at, duration_min, warranty, notes)
  values (p_request, v_center, p_cost, p_inspection, p_starts, p_duration, p_warranty, p_notes);
  if r.status = 'waiting_quotes' then perform set_status(p_request, 'quotes_received'); end if;
  perform notify(r.customer_id, p_request, 'You received a new quotation');
end $$;

create function select_quotation(p_quote uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r repair_requests; q service_quotations; c record;
begin
  perform need_user();
  select * into q from service_quotations where id = p_quote;
  -- Row lock: a second simultaneous selection waits here, then sees the new status.
  select * into r from repair_requests where id = q.request_id for update;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'Quotation not found'; end if;
  if r.status <> 'quotes_received' or r.selected_center_id is not null then
    raise exception 'A service center has already been selected or the request is closed'; end if;
  if q.starts_at <= now() then raise exception 'The proposed time has passed'; end if;
  update service_quotations set status = case when id = p_quote then 'selected' else 'not_selected' end::quote_status
   where request_id = r.id;
  update repair_requests set selected_center_id = q.center_id where id = r.id;
  perform set_status(r.id, 'center_selected');
  for c in select s.owner_id, sq.status from service_quotations sq join service_centers s on s.id = sq.center_id where sq.request_id = r.id loop
    perform notify(c.owner_id, r.id, case when c.status = 'selected' then 'Your quotation was selected' else 'The customer chose another center' end);
  end loop;
end $$;

create function add_technician(p_email text, p_name text, p_phone text, p_categories text[], p_start time, p_end time, p_days int[])
returns void language plpgsql security definer set search_path = public as $$
begin
  perform need_user();
  if my_center() is null then raise exception 'Register your center first'; end if;
  insert into technicians (center_id, email, name, phone, categories, work_start, work_end, work_days)
  values (my_center(), lower(trim(p_email)), p_name, p_phone, p_categories, p_start, p_end, p_days);
end $$;

create function set_technician_active(p_tech uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not p_active and exists (select 1 from technician_assignments a join repair_requests r on r.id = a.request_id
     where a.technician_id = p_tech and a.active and r.status in ('technician_assigned','on_the_way','work_started')) then
    raise exception 'Reassign this technician''s open jobs first'; end if;
  update technicians set active = p_active where id = p_tech and center_id = my_center();
  if not found then raise exception 'Technician not found'; end if;
end $$;

-- A technician signs up with the invited email; a confirmed email is the proof of identity.
create function claim_technician_invite() returns boolean language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select lower(email) into v_email from auth.users where id = need_user() and email_confirmed_at is not null;
  update technicians set user_id = auth.uid() where email = v_email and user_id is null
    and exists (select 1 from profiles where id = auth.uid() and role = 'customer')
    and not exists (select 1 from repair_requests where customer_id = auth.uid());
  if not found then return false; end if;
  update profiles set role = 'technician' where id = auth.uid();
  return true;
end $$;

-- Uses the time the customer accepted; it cannot be changed here.
create function assign_technician(p_request uuid, p_tech uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r repair_requests; q service_quotations; t technicians; s timestamp; e timestamp;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.selected_center_id is distinct from my_center() then raise exception 'Job not found'; end if;
  if r.status not in ('center_selected','technician_assigned') then raise exception 'This job cannot be reassigned now'; end if;
  select * into t from technicians where id = p_tech and center_id = my_center() and active;
  if t.id is null then raise exception 'Technician not available'; end if;
  if not r.category = any(t.categories) then raise exception 'Technician does not repair this appliance'; end if;
  select * into q from service_quotations where request_id = p_request and status = 'selected';
  s := q.starts_at at time zone 'Asia/Kolkata';
  e := s + make_interval(mins => q.duration_min);
  if not extract(isodow from s)::int = any(t.work_days) or s::date <> e::date or s::time < t.work_start or e::time > t.work_end then
    raise exception 'Outside this technician''s working hours'; end if;
  update technician_assignments set active = false where request_id = p_request and active;
  begin
    insert into technician_assignments (request_id, technician_id, during)
    values (p_request, p_tech, tstzrange(q.starts_at, q.starts_at + make_interval(mins => q.duration_min)));
  exception when exclusion_violation then
    raise exception 'Technician already has a job in this time slot';
  end;
  insert into job_otps (request_id, code) values (p_request, lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 1000000)::text, 6, '0'))
    on conflict (request_id) do update set attempts = 0;
  perform set_status(p_request, 'technician_assigned');
  perform notify(t.user_id, p_request, 'A new job was assigned to you');
  perform notify(r.customer_id, p_request, t.name || ' has been assigned to your repair');
end $$;

-- Returns false for a wrong code, so that the failed attempt is still counted.
create function update_job(p_request uuid, p_status request_status, p_otp text default null, p_final_cost numeric default null)
returns boolean language plpgsql security definer set search_path = public as $$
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
    if o.attempts >= 5 then raise exception 'Too many wrong codes. Ask the service center to reassign the job'; end if;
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

create function request_extra_cost(p_request uuid, p_amount numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform need_user();
  if not is_assigned_tech(p_request) or not exists (select 1 from repair_requests where id = p_request and status = 'work_started') then
    raise exception 'Extra cost can be requested only while work is in progress'; end if;
  insert into cost_approvals (request_id, extra_amount, reason) values (p_request, p_amount, p_reason);
  perform notify((select customer_id from repair_requests where id = p_request), p_request, 'Please review an extra repair cost');
end $$;

create function answer_extra_cost(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update cost_approvals set status = case when p_approve then 'approved' else 'rejected' end
   where id = p_id and status = 'pending' and is_request_customer(request_id);
  if not found then raise exception 'Nothing to approve'; end if;
end $$;

create function cancel_request(p_request uuid) returns void language plpgsql security definer set search_path = public as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'Request not found'; end if;
  if r.status not in ('waiting_quotes','quotes_received','center_selected','technician_assigned') then
    raise exception 'This request can no longer be cancelled'; end if;
  update technician_assignments set active = false where request_id = p_request;
  perform set_status(p_request, 'cancelled');
  perform notify((select owner_id from service_centers where id = r.selected_center_id), p_request, 'The customer cancelled a job');
end $$;

create function submit_rating(p_request uuid, p_technician int, p_center int, p_review text)
returns void language plpgsql security definer set search_path = public as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() or r.status <> 'completed' then
    raise exception 'Only your completed, unrated jobs can be rated'; end if;
  insert into customer_ratings (request_id, customer_id, center_id, technician_id, technician_score, center_score, review)
  select p_request, auth.uid(), r.selected_center_id, technician_id, p_technician, p_center, p_review
    from technician_assignments where request_id = p_request and active;
  perform set_status(p_request, 'closed');
end $$;

create function center_rating(p_center uuid) returns table (average numeric, reviews bigint)
language sql stable security definer set search_path = public as
$$ select round(avg(center_score), 1), count(*) from customer_ratings where center_id = p_center $$;

create function mark_notifications_read() returns void language sql security definer set search_path = public as
$$ update notifications set read = true where user_id = auth.uid() $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function my_center(), is_platform_admin(), is_request_customer(uuid), is_selected_center(uuid),
  is_broadcast_to_me(uuid), is_assigned_tech(uuid), register_center, verify_center, submit_request, submit_quotation,
  select_quotation, add_technician, set_technician_active, claim_technician_invite, assign_technician, update_job,
  request_extra_cost, answer_extra_cost, cancel_request, submit_rating, center_rating, mark_notifications_read
  to authenticated;
