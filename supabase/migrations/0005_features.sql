-- Remaining specification features. Same rules as before: browsers read through RLS and write through functions.
alter type quote_status add value if not exists 'withdrawn';

alter table service_centers add column details text check (length(details) <= 1000), add column hours text check (length(hours) <= 120),
  add column lat double precision check (lat between -90 and 90), add column lng double precision check (lng between -180 and 180);
alter table technicians add column employee_id text check (length(employee_id) <= 40), add column skills text check (length(skills) <= 300),
  add column experience_years numeric check (experience_years between 0 and 70);
alter table request_private add column lat double precision check (lat between -90 and 90), add column lng double precision check (lng between -180 and 180);
alter table customer_ratings add column details jsonb not null default '{}';

create table addresses (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles on delete cascade,
  label text not null check (length(label) between 1 and 40), address text not null check (length(address) between 1 and 500),
  locality text not null check (length(locality) <= 120), pin text not null check (pin ~ '^[0-9]{6}$'));
create table technician_time_off (
  id uuid primary key default gen_random_uuid(), technician_id uuid not null references technicians on delete cascade,
  during tstzrange not null);
create table reschedules (
  id uuid primary key default gen_random_uuid(), request_id uuid not null references repair_requests on delete cascade,
  proposed_by uuid not null references profiles, starts_at timestamptz not null, reason text not null check (length(reason) between 1 and 300),
  status text not null default 'pending' check (status in ('pending','accepted','declined')), created_at timestamptz not null default now());
create unique index one_pending_reschedule on reschedules (request_id) where status = 'pending';
create table job_events (
  id bigint generated always as identity primary key, request_id uuid not null references repair_requests on delete cascade,
  kind text not null check (kind in ('unreachable','reschedule_required','inspection_required','awaiting_approval','released','cancelled')),
  note text check (length(note) <= 500), created_by uuid references profiles, created_at timestamptz not null default now());
create table inspections (
  request_id uuid primary key references repair_requests on delete cascade, appliance_condition text not null check (length(appliance_condition) between 1 and 500),
  problem text not null check (length(problem) between 1 and 1000), suggestion text not null check (length(suggestion) between 1 and 1000),
  parts text check (length(parts) <= 500), estimate numeric check (estimate between 0 and 10000000), notes text check (length(notes) <= 1000),
  recommendation text not null check (recommendation in ('repair','sell','recycle')), created_at timestamptz not null default now());
create table invoices (
  id uuid primary key default gen_random_uuid(), number bigint generated always as identity (start with 1001) unique,
  request_id uuid not null unique references repair_requests, parts_cost numeric not null check (parts_cost between 0 and 10000000),
  labour_cost numeric not null check (labour_cost between 0 and 10000000), inspection_charge numeric not null check (inspection_charge between 0 and 10000000),
  discount numeric not null check (discount between 0 and 10000000), total numeric not null check (total between 0 and 10000000),
  warranty_terms text, warranty_until date, issued_at timestamptz not null default now());
create table complaints (
  id uuid primary key default gen_random_uuid(), request_id uuid not null references repair_requests,
  customer_id uuid not null references profiles, center_id uuid not null references service_centers,
  kind text not null check (kind in ('Poor service','Technician behaviour','Incorrect charges','Incomplete repair','Delayed service','Other')),
  message text not null check (length(message) between 5 and 1000), response text check (length(response) <= 1000),
  status text not null default 'open' check (status in ('open','responded','resolved')), created_at timestamptz not null default now());

create table disposals (
  id uuid primary key default gen_random_uuid(), customer_id uuid not null references profiles,
  kind text not null check (kind in ('sell','recycle')), category text not null check (length(category) <= 60),
  brand text not null check (length(brand) <= 80), condition text not null check (length(condition) between 5 and 1000),
  pin text not null check (pin ~ '^[0-9]{6}$'), center_id uuid references service_centers,
  status text not null default 'requested' check (status in ('requested','accepted','pickup_scheduled','collected','handed_over','closed','cancelled')),
  created_at timestamptz not null default now());
create table disposal_private (
  disposal_id uuid primary key references disposals on delete cascade, contact_name text not null check (length(contact_name) between 1 and 100),
  phone text not null check (length(phone) between 10 and 20), address text not null check (length(address) between 1 and 500));
create table disposal_offers (
  id uuid primary key default gen_random_uuid(), disposal_id uuid not null references disposals on delete cascade,
  center_id uuid not null references service_centers, amount numeric not null check (amount between 0 and 10000000),
  note text check (length(note) <= 500), status text not null default 'submitted' check (status in ('submitted','accepted','declined')),
  unique (disposal_id, center_id));
create table disposal_events (
  id bigint generated always as identity primary key, disposal_id uuid not null references disposals on delete cascade,
  status text not null, note text check (length(note) <= 500), recycler_name text check (length(recycler_name) <= 120),
  recycler_authorisation text check (length(recycler_authorisation) <= 80), created_at timestamptz not null default now());
create table deletion_requests (user_id uuid primary key references profiles on delete cascade, created_at timestamptz not null default now());
create table ai_usage (user_id uuid not null references profiles on delete cascade, day date not null, used int not null default 0, primary key (user_id, day));

create function can_bid(p_pin text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from service_centers where id = my_center() and status = 'verified' and p_pin = any(service_pins)) $$;
create function owns_disposal(d uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from disposals where id = d and customer_id = auth.uid()) $$;
create function handles_disposal(d uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from disposals where id = d and center_id = my_center() and status <> 'cancelled') and is_verified_center(my_center()) $$;
create function job_party(r uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select is_request_customer(r) or is_selected_center(r) or is_assigned_tech(r) $$;

do $$ declare t text; begin
  foreach t in array array['addresses','technician_time_off','reschedules','job_events','inspections','invoices','complaints',
    'disposals','disposal_private','disposal_offers','disposal_events','deletion_requests','ai_usage'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    if t <> 'ai_usage' then execute format('grant select on %I to authenticated', t); end if;
  end loop;
end $$;
create policy own on addresses for select using (user_id = auth.uid());
create policy own on technician_time_off for select using (exists (select 1 from technicians t where t.id = technician_id and (t.center_id = my_center() or t.user_id = auth.uid())));
create policy parties on reschedules for select using (job_party(request_id));
create policy parties on job_events for select using (job_party(request_id));
create policy parties on inspections for select using (job_party(request_id));
create policy parties on invoices for select using (is_request_customer(request_id) or is_selected_center(request_id));
create policy parties on complaints for select using (customer_id = auth.uid() or (center_id = my_center() and is_verified_center(center_id)) or is_platform_admin());
create policy parties on disposals for select using (customer_id = auth.uid() or (center_id = my_center() and is_verified_center(center_id)) or (status = 'requested' and can_bid(pin)));
create policy parties on disposal_private for select using (owns_disposal(disposal_id) or handles_disposal(disposal_id));
create policy parties on disposal_offers for select using (center_id = my_center() or owns_disposal(disposal_id));
create policy parties on disposal_events for select using (owns_disposal(disposal_id) or handles_disposal(disposal_id));
create policy own on deletion_requests for select using (user_id = auth.uid() or is_platform_admin());

-- Account and business details ------------------------------------------------
create function update_profile(p_name text, p_phone text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin update profiles set full_name = trim(p_name), phone = trim(p_phone) where id = need_user(); end $$;

create function save_address(p_label text, p_address text, p_locality text, p_pin text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from profiles where id = need_user() for update;
  if (select count(*) from addresses where user_id = auth.uid()) >= 5 then raise exception 'You can save up to 5 addresses'; end if;
  insert into addresses (user_id, label, address, locality, pin) values (auth.uid(), p_label, p_address, p_locality, p_pin);
end $$;
create function delete_address(p_id uuid) returns void language sql security definer set search_path = public, pg_temp as
$$ delete from addresses where id = p_id and user_id = auth.uid() $$;

create function update_center(p_name text, p_phone text, p_address text, p_pin text, p_service_pins text[], p_categories text[],
  p_details text, p_hours text, p_lat double precision, p_lng double precision) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  update service_centers set name = p_name, phone = p_phone, address = p_address, pin = p_pin, service_pins = p_service_pins,
    categories = p_categories, details = p_details, hours = p_hours, lat = p_lat, lng = p_lng where owner_id = auth.uid();
  if not found then raise exception 'Register your center first'; end if;
end $$;
create trigger audit_details after update of name, address on service_centers for each row execute function audit();

create function update_technician(p_tech uuid, p_name text, p_phone text, p_categories text[], p_start time, p_end time, p_days int[],
  p_employee_id text, p_skills text, p_experience numeric) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  update technicians set name = p_name, phone = p_phone, categories = p_categories, work_start = p_start, work_end = p_end,
    work_days = p_days, employee_id = p_employee_id, skills = p_skills, experience_years = p_experience
  where id = p_tech and center_id = my_center();
  if not found then raise exception 'Technician not found'; end if;
end $$;

create function add_time_off(p_tech uuid, p_from timestamptz, p_to timestamptz) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  perform 1 from technicians where id = p_tech and (center_id = my_center() or user_id = auth.uid()) for update;
  if not found then raise exception 'Technician not found'; end if;
  if p_to <= p_from then raise exception 'The end must be after the start'; end if;
  if exists (select 1 from technician_assignments a join repair_requests r on r.id = a.request_id where a.technician_id = p_tech and a.active
      and r.status in ('technician_assigned','on_the_way','work_started') and a.during && tstzrange(p_from, p_to)) then
    raise exception 'There is already a job in that period'; end if;
  insert into technician_time_off (technician_id, during) values (p_tech, tstzrange(p_from, p_to));
end $$;
create function remove_time_off(p_id uuid) returns void language sql security definer set search_path = public, pg_temp as
$$ delete from technician_time_off o using technicians t where o.id = p_id and t.id = o.technician_id and (t.center_id = my_center() or t.user_id = auth.uid()) $$;

create or replace function guard_assignment() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from technicians t join service_centers c on c.id = t.center_id
   where t.id = new.technician_id and t.active and c.status = 'verified' for share of c;
  if not found then raise exception 'Technician not available'; end if;
  perform 1 from technicians where id = new.technician_id for update;
  if exists (select 1 from technician_time_off where technician_id = new.technician_id and during && new.during) then
    raise exception 'Technician is marked unavailable at that time'; end if;
  return new;
end $$;

-- Who could take this job, using the same rules that assignment enforces.
create function available_technicians(p_request uuid) returns table (id uuid, name text, jobs_that_day bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, (select count(*) from technician_assignments a where a.technician_id = t.id and a.active
          and (lower(a.during) at time zone 'Asia/Kolkata')::date = (q.starts_at at time zone 'Asia/Kolkata')::date)
    from repair_requests r
    join service_quotations q on q.request_id = r.id and q.status = 'selected'
    join technicians t on t.center_id = r.selected_center_id and t.active and r.category = any(t.categories)
   cross join lateral (select q.starts_at at time zone 'Asia/Kolkata' as s, (q.starts_at + make_interval(mins => q.duration_min)) at time zone 'Asia/Kolkata' as e,
          tstzrange(q.starts_at, q.starts_at + make_interval(mins => q.duration_min)) as slot) x
   where r.id = p_request and r.selected_center_id = my_center() and is_verified_center(my_center())
     and extract(isodow from x.s)::int = any(t.work_days) and x.s::date = x.e::date and x.s::time >= t.work_start and x.e::time <= t.work_end
     and not exists (select 1 from technician_assignments a where a.technician_id = t.id and a.active and a.request_id <> r.id and a.during && x.slot)
     and not exists (select 1 from technician_time_off o where o.technician_id = t.id and o.during && x.slot)
   order by 3, 2
$$;

-- Booking changes ---------------------------------------------------------------
create or replace function select_quotation(p_quote uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests; q service_quotations; c record;
begin
  perform need_user();
  select * into q from service_quotations where id = p_quote;
  select * into r from repair_requests where id = q.request_id for update;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'Quotation not found'; end if;
  if r.status <> 'quotes_received' or r.selected_center_id is not null then
    raise exception 'A service center has already been selected or the request is closed'; end if;
  select * into q from service_quotations where id = p_quote;
  if q.status <> 'submitted' then raise exception 'This quotation is no longer available'; end if;
  if q.starts_at <= now() then raise exception 'The proposed time has passed'; end if;
  update service_quotations set status = case when id = p_quote then 'selected' else 'not_selected' end::quote_status
   where request_id = r.id and status <> 'withdrawn';
  update repair_requests set selected_center_id = q.center_id where id = r.id;
  perform set_status(r.id, 'center_selected');
  for c in select s.owner_id, sq.status from service_quotations sq join service_centers s on s.id = sq.center_id where sq.request_id = r.id loop
    perform notify(c.owner_id, r.id, case when c.status = 'selected' then 'Your quotation was selected' else 'The customer chose another center' end);
  end loop;
end $$;

create function release_job(p_request uuid, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests; v uuid := my_center();
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or v is null or r.selected_center_id is distinct from v then raise exception 'Job not found'; end if;
  if r.status not in ('center_selected','technician_assigned') then raise exception 'This job can no longer be released'; end if;
  update technician_assignments set active = false where request_id = p_request and active;
  update reschedules set status = 'declined' where request_id = p_request and status = 'pending';
  update service_quotations set status = case when center_id = v then 'withdrawn' else 'submitted' end::quote_status
   where request_id = p_request and status <> 'withdrawn';
  delete from request_broadcasts where request_id = p_request and center_id = v;
  update repair_requests set selected_center_id = null where id = p_request;
  perform set_status(p_request, case when exists (select 1 from service_quotations where request_id = p_request and status = 'submitted')
    then 'quotes_received' else 'waiting_quotes' end::request_status);
  insert into job_events (request_id, kind, note, created_by) values (p_request, 'released', p_reason, auth.uid());
  perform notify(r.customer_id, p_request, 'The service center cannot take your job. Your request is open again');
end $$;

drop function cancel_request(uuid);
create function cancel_request(p_request uuid, p_reason text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'Request not found'; end if;
  if r.status not in ('waiting_quotes','quotes_received','center_selected','technician_assigned') then
    raise exception 'This request can no longer be cancelled'; end if;
  update technician_assignments set active = false where request_id = p_request;
  update reschedules set status = 'declined' where request_id = p_request and status = 'pending';
  insert into job_events (request_id, kind, note, created_by) values (p_request, 'cancelled', p_reason, auth.uid());
  perform set_status(p_request, 'cancelled');
  perform notify((select owner_id from service_centers where id = r.selected_center_id), p_request, 'The customer cancelled a job');
end $$;

create function propose_reschedule(p_request uuid, p_starts timestamptz, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not (is_request_customer(p_request) or is_selected_center(p_request)) then raise exception 'Job not found'; end if;
  if r.status not in ('center_selected','technician_assigned') then raise exception 'This job cannot be rescheduled now'; end if;
  if p_starts <= now() then raise exception 'Choose a future time'; end if;
  insert into reschedules (request_id, proposed_by, starts_at, reason) values (p_request, auth.uid(), p_starts, p_reason);
  perform notify(case when r.customer_id = auth.uid() then (select owner_id from service_centers where id = r.selected_center_id) else r.customer_id end,
    p_request, 'A new visit time was proposed');
end $$;

create function answer_reschedule(p_id uuid, p_accept boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare x reschedules; r repair_requests;
begin
  perform need_user();
  select * into x from reschedules where id = p_id;
  select * into r from repair_requests where id = x.request_id for update;
  select * into x from reschedules where id = p_id;
  if x.id is null or x.status <> 'pending' or x.proposed_by = auth.uid()
     or not (is_request_customer(x.request_id) or is_selected_center(x.request_id)) then raise exception 'Nothing to answer'; end if;
  update reschedules set status = case when p_accept then 'accepted' else 'declined' end where id = p_id;
  if p_accept then
    if x.starts_at <= now() or r.status not in ('center_selected','technician_assigned') then raise exception 'That time is no longer possible'; end if;
    update service_quotations set starts_at = x.starts_at where request_id = x.request_id and status = 'selected';
    update technician_assignments set active = false where request_id = x.request_id and active;
    if r.status = 'technician_assigned' then perform set_status(x.request_id, 'center_selected'); end if;
  end if;
  perform notify(x.proposed_by, x.request_id, case when p_accept then 'The new visit time was accepted' else 'The new visit time was declined' end);
end $$;

-- Work records ------------------------------------------------------------------
create function set_request_location(p_request uuid, p_lat double precision, p_lng double precision) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  if not is_request_customer(p_request) then raise exception 'Request not found'; end if;
  update request_private set lat = p_lat, lng = p_lng where request_id = p_request;
end $$;

create function report_job_issue(p_request uuid, p_kind text, p_note text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not is_assigned_tech(p_request) or r.status not in ('technician_assigned','on_the_way','work_started') then
    raise exception 'Job not found'; end if;
  if p_kind not in ('unreachable','reschedule_required','inspection_required','awaiting_approval') then raise exception 'Unknown issue'; end if;
  if (select count(*) from job_events where request_id = p_request) >= 20 then raise exception 'Too many reports for this job'; end if;
  insert into job_events (request_id, kind, note, created_by) values (p_request, p_kind, p_note, auth.uid());
  perform notify(r.customer_id, p_request, 'Technician update: ' || replace(p_kind, '_', ' '));
  perform notify((select owner_id from service_centers where id = r.selected_center_id), p_request, 'Technician reported: ' || replace(p_kind, '_', ' '));
end $$;

create function save_inspection(p_request uuid, p_condition text, p_problem text, p_suggestion text, p_parts text, p_estimate numeric, p_notes text, p_recommendation text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform need_user();
  perform 1 from repair_requests where id = p_request and status = 'work_started' for update;
  if not found or not is_assigned_tech(p_request) then raise exception 'Inspection can be recorded only while work is in progress'; end if;
  insert into inspections values (p_request, p_condition, p_problem, p_suggestion, p_parts, p_estimate, p_notes, p_recommendation)
  on conflict (request_id) do update set appliance_condition = excluded.appliance_condition, problem = excluded.problem, suggestion = excluded.suggestion,
    parts = excluded.parts, estimate = excluded.estimate, notes = excluded.notes, recommendation = excluded.recommendation;
  perform notify((select customer_id from repair_requests where id = p_request), p_request, 'The technician recorded an inspection report');
end $$;

create function issue_invoice(p_request uuid, p_parts numeric, p_labour numeric, p_inspection numeric, p_discount numeric, p_warranty_until date)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests; w text;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or not is_selected_center(p_request) or r.final_cost is null then raise exception 'Only a completed job can be invoiced'; end if;
  if p_parts + p_labour + p_inspection - p_discount <> r.final_cost then raise exception 'The invoice must add up to the final cost (%)', r.final_cost; end if;
  select warranty into w from service_quotations where request_id = p_request and status = 'selected';
  if p_warranty_until is not null and coalesce(w, '') = '' then raise exception 'No warranty was offered in the quotation'; end if;
  insert into invoices (request_id, parts_cost, labour_cost, inspection_charge, discount, total, warranty_terms, warranty_until)
  values (p_request, p_parts, p_labour, p_inspection, p_discount, r.final_cost, w, p_warranty_until);
  perform notify(r.customer_id, p_request, 'Your invoice is ready');
end $$;

-- Feedback ------------------------------------------------------------------------
drop function submit_rating(uuid, int, int, text);
create function submit_rating(p_request uuid, p_technician int, p_center int, p_review text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() or r.status <> 'completed' then
    raise exception 'Only your completed, unrated jobs can be rated'; end if;
  if length(p_details::text) > 400 or jsonb_typeof(p_details) <> 'object'
     or exists (select 1 from jsonb_each_text(p_details) e where e.value !~ '^[1-5]$') then raise exception 'Invalid scores'; end if;
  insert into customer_ratings (request_id, customer_id, center_id, technician_id, technician_score, center_score, review, details)
  select p_request, auth.uid(), r.selected_center_id, technician_id, p_technician, p_center, p_review, p_details
    from technician_assignments where request_id = p_request and active;
  perform set_status(p_request, 'closed');
end $$;

create function center_reviews(p_center uuid) returns table (score int, review text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as
$$ select center_score, review, created_at from customer_ratings where center_id = p_center and coalesce(review, '') <> '' and is_verified_center(p_center)
   order by created_at desc limit 10 $$;

create function file_complaint(p_request uuid, p_kind text, p_message text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r repair_requests;
begin
  perform need_user();
  select * into r from repair_requests where id = p_request for update;
  if r.id is null or r.customer_id <> auth.uid() or r.selected_center_id is null then raise exception 'Choose a job with a selected center'; end if;
  if (select count(*) from complaints where request_id = p_request and status <> 'resolved') >= 3 then raise exception 'Too many open complaints'; end if;
  insert into complaints (request_id, customer_id, center_id, kind, message) values (p_request, auth.uid(), r.selected_center_id, p_kind, p_message);
  perform notify((select owner_id from service_centers where id = r.selected_center_id), p_request, 'A customer filed a complaint');
end $$;
create function respond_complaint(p_id uuid, p_response text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c complaints;
begin
  perform need_user();
  update complaints set response = p_response, status = 'responded' where id = p_id and center_id = my_center() and is_verified_center(center_id) and status <> 'resolved' returning * into c;
  if c.id is null then raise exception 'Complaint not found'; end if;
  perform notify(c.customer_id, c.request_id, 'The service center replied to your complaint');
end $$;
create function resolve_complaint(p_id uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update complaints set status = 'resolved' where id = p_id and customer_id = need_user();
  if not found then raise exception 'Complaint not found'; end if;
end $$;

-- Sell and recycle ----------------------------------------------------------------
create function create_disposal(p_kind text, p_category text, p_brand text, p_condition text, p_pin text, p_name text, p_phone text, p_address text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid; c record;
begin
  perform 1 from profiles where id = need_user() and role = 'customer' for update;
  if not found then raise exception 'Only customers can do this'; end if;
  if (select count(*) from disposals where customer_id = auth.uid() and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You have reached the daily limit'; end if;
  insert into disposals (customer_id, kind, category, brand, condition, pin) values (auth.uid(), p_kind, p_category, p_brand, p_condition, p_pin) returning id into v;
  insert into disposal_private values (v, p_name, p_phone, p_address);
  insert into disposal_events (disposal_id, status) values (v, 'requested');
  for c in select owner_id from service_centers where status = 'verified' and p_pin = any(service_pins) loop
    perform notify(c.owner_id, null, 'New ' || p_kind || ' request: ' || p_category);
  end loop;
  return v;
end $$;

create function offer_disposal(p_id uuid, p_amount numeric, p_note text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d disposals;
begin
  perform need_user();
  select * into d from disposals where id = p_id for update;
  if d.id is null or d.status <> 'requested' or not can_bid(d.pin) then raise exception 'Request not available'; end if;
  insert into disposal_offers (disposal_id, center_id, amount, note) values (p_id, my_center(), p_amount, p_note);
  perform notify(d.customer_id, null, 'You received an offer for your ' || d.category);
end $$;

create function accept_offer(p_offer uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare o disposal_offers; d disposals;
begin
  perform need_user();
  select * into o from disposal_offers where id = p_offer;
  select * into d from disposals where id = o.disposal_id for update;
  if d.id is null or d.customer_id <> auth.uid() then raise exception 'Offer not found'; end if;
  if d.status <> 'requested' then raise exception 'An offer has already been accepted or the request is closed'; end if;
  if not is_verified_center(o.center_id) then raise exception 'This center is no longer available'; end if;
  update disposal_offers set status = case when id = p_offer then 'accepted' else 'declined' end where disposal_id = d.id;
  update disposals set status = 'accepted', center_id = o.center_id where id = d.id;
  insert into disposal_events (disposal_id, status) values (d.id, 'accepted');
  perform notify((select owner_id from service_centers where id = o.center_id), null, 'Your offer was accepted');
end $$;

create function cancel_disposal(p_id uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d disposals;
begin
  perform need_user();
  select * into d from disposals where id = p_id for update;
  if d.id is null or d.customer_id <> auth.uid() or d.status not in ('requested','accepted','pickup_scheduled') then raise exception 'This can no longer be cancelled'; end if;
  update disposals set status = 'cancelled' where id = p_id;
  insert into disposal_events (disposal_id, status) values (p_id, 'cancelled');
  perform notify((select owner_id from service_centers where id = d.center_id), null, 'A ' || d.kind || ' pickup was cancelled');
end $$;

create function advance_disposal(p_id uuid, p_status text, p_note text, p_recycler text, p_authorisation text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d disposals;
begin
  perform need_user();
  select * into d from disposals where id = p_id for update;
  if d.id is null or not handles_disposal(p_id) then raise exception 'Request not found'; end if;
  if not ((d.status = 'accepted' and p_status = 'pickup_scheduled') or (d.status = 'pickup_scheduled' and p_status = 'collected')
       or (d.status = 'collected' and d.kind = 'recycle' and p_status = 'handed_over')
       or (d.status = 'collected' and d.kind = 'sell' and p_status = 'closed')
       or (d.status = 'handed_over' and p_status = 'closed')) then raise exception 'Invalid status change'; end if;
  if p_status = 'handed_over' and (coalesce(trim(p_recycler), '') = '' or coalesce(trim(p_authorisation), '') = '') then
    raise exception 'Record the recycler name and authorisation number'; end if;
  update disposals set status = p_status where id = p_id;
  insert into disposal_events (disposal_id, status, note, recycler_name, recycler_authorisation) values (p_id, p_status, p_note, p_recycler, p_authorisation);
  perform notify(d.customer_id, null, 'Your ' || d.kind || ' request: ' || replace(p_status, '_', ' '));
end $$;

create function request_account_deletion() returns void language sql security definer set search_path = public, pg_temp as
$$ insert into deletion_requests (user_id) values (need_user()) on conflict do nothing $$;

create function consume_ai_quota() returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  insert into ai_usage values (need_user(), current_date, 1)
    on conflict (user_id, day) do update set used = ai_usage.used + 1 returning used into n;
  return n <= 30;
end $$;

-- Private files -------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('job-media', 'job-media', false, 20971520, array['image/jpeg','image/png','image/webp','video/mp4','video/webm']),
 ('center-docs', 'center-docs', false, 5242880, array['image/jpeg','image/png','application/pdf']);

create function path_uuid(p text) returns uuid language sql immutable set search_path = public, pg_temp as
$$ select case when split_part(p, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(p, '/', 1)::uuid end $$;
create function can_see_media(p text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select job_party(path_uuid(p)) or exists (select 1 from repair_requests r where r.id = path_uuid(p) and r.selected_center_id is null
     and r.status <> 'cancelled' and is_broadcast_to_me(r.id)) $$;
create function can_add_media(p text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p ~ '^[0-9a-f-]{36}/(problem|before|after)-[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm)$'
   and (select count(*) from storage.objects o where o.bucket_id = 'job-media' and o.name like split_part(p, '/', 1) || '/%') < 12
   and exists (select 1 from repair_requests r where r.id = path_uuid(p) and (
     (split_part(p, '/', 2) like 'problem-%' and r.customer_id = auth.uid() and r.status not in ('completed','closed','cancelled'))
     or (split_part(p, '/', 2) not like 'problem-%' and is_assigned_tech(r.id) and r.status in ('on_the_way','work_started'))))
$$;

create policy rx_media_read on storage.objects for select to authenticated using (bucket_id = 'job-media' and public.can_see_media(name));
create policy rx_media_add on storage.objects for insert to authenticated with check (bucket_id = 'job-media' and public.can_add_media(name));
create policy rx_docs_read on storage.objects for select to authenticated using (bucket_id = 'center-docs' and (public.path_uuid(name) = public.my_center() or public.is_platform_admin()));
create policy rx_docs_add on storage.objects for insert to authenticated with check (bucket_id = 'center-docs' and public.path_uuid(name) = public.my_center()
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|pdf)$');

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(array[
    'can_bid','owns_disposal','handles_disposal','job_party','update_profile','save_address','delete_address','update_center','update_technician',
    'add_time_off','remove_time_off','available_technicians','select_quotation','release_job','cancel_request','propose_reschedule','answer_reschedule',
    'set_request_location','report_job_issue','save_inspection','issue_invoice','submit_rating','center_reviews','file_complaint','respond_complaint',
    'resolve_complaint','create_disposal','offer_disposal','accept_offer','cancel_disposal','advance_disposal','request_account_deletion',
    'consume_ai_quota','path_uuid','can_see_media','can_add_media']) loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
