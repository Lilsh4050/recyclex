-- Sign-up: only customer and center_admin can be self-chosen.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, role, full_name, phone) values (
    new.id,
    case when new.raw_user_meta_data->>'role' = 'center_admin' then 'center_admin' else 'customer' end::user_role,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Helpers are security definer so policies do not recurse into each other.
create function my_center() returns uuid language sql stable security definer set search_path = public as
$$ select id from service_centers where owner_id = auth.uid() $$;

create function is_platform_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'platform_admin') $$;

create function is_request_customer(r uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from repair_requests where id = r and customer_id = auth.uid()) $$;

create function is_selected_center(r uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from repair_requests where id = r and selected_center_id = my_center()) $$;

create function is_broadcast_to_me(r uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from request_broadcasts where request_id = r and center_id = my_center()) $$;

create function is_assigned_tech(r uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from technician_assignments a join technicians t on t.id = a.technician_id
   where a.request_id = r and a.active and t.active and t.user_id = auth.uid()) $$;

alter table profiles enable row level security;
alter table service_centers enable row level security;
alter table technicians enable row level security;
alter table repair_requests enable row level security;
alter table request_private enable row level security;
alter table request_broadcasts enable row level security;
alter table service_quotations enable row level security;
alter table technician_assignments enable row level security;
alter table job_status_history enable row level security;
alter table job_otps enable row level security;
alter table cost_approvals enable row level security;
alter table customer_ratings enable row level security;
alter table notifications enable row level security;

create policy read_own on profiles for select using (id = auth.uid());

create policy read_center on service_centers for select
  using (status = 'verified' or owner_id = auth.uid() or is_platform_admin());

create policy read_technician on technicians for select using (
  user_id = auth.uid() or center_id = my_center()
  or exists (select 1 from technician_assignments a where a.technician_id = technicians.id and a.active and is_request_customer(a.request_id)));

create policy read_request on repair_requests for select using (
  customer_id = auth.uid()
  or selected_center_id = my_center()
  or (selected_center_id is null and status <> 'cancelled' and is_broadcast_to_me(id))
  or is_assigned_tech(id));

create policy read_private on request_private for select using (
  is_request_customer(request_id) or is_selected_center(request_id)
  or (is_assigned_tech(request_id) and exists (select 1 from repair_requests r where r.id = request_id and r.status not in ('closed','cancelled'))));

create policy read_broadcast on request_broadcasts for select using (center_id = my_center());

create policy read_quote on service_quotations for select
  using (center_id = my_center() or is_request_customer(request_id) or is_assigned_tech(request_id));

create policy read_assignment on technician_assignments for select
  using (is_request_customer(request_id) or is_selected_center(request_id) or is_assigned_tech(request_id));

create policy read_history on job_status_history for select
  using (is_request_customer(request_id) or is_selected_center(request_id) or is_assigned_tech(request_id));

create policy read_otp on job_otps for select using (is_request_customer(request_id));

create policy read_cost on cost_approvals for select
  using (is_request_customer(request_id) or is_selected_center(request_id) or is_assigned_tech(request_id));

create policy read_rating on customer_ratings for select using (
  customer_id = auth.uid() or center_id = my_center()
  or exists (select 1 from technicians t where t.id = technician_id and t.user_id = auth.uid()));

create policy read_notification on notifications for select using (user_id = auth.uid());

-- Browsers may only read tables. Every change goes through a checked function.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
