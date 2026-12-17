-- A center can remove a technician. With no job history the row is deleted; otherwise it is retired so old jobs and ratings keep their names.
alter table technicians add column removed_at timestamptz;

create function remove_technician(p_tech uuid) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t technicians%rowtype;
begin
  perform need_user();
  select * into t from technicians where id = p_tech and center_id = my_center() and removed_at is null for update;
  if not found then raise exception 'Technician not found'; end if;
  if exists (select 1 from technician_assignments a join repair_requests r on r.id = a.request_id
     where a.technician_id = p_tech and a.active and r.status in ('technician_assigned','on_the_way','work_started')) then
    raise exception 'Reassign this technician''s open jobs first'; end if;
  if t.user_id is not null then update profiles set role = 'customer' where id = t.user_id and role = 'technician'; end if;
  if exists (select 1 from technician_assignments where technician_id = p_tech)
     or exists (select 1 from customer_ratings where technician_id = p_tech) then
    update technicians set active = false, removed_at = now(), user_id = null,
      email = 'removed-' || id || '@removed.invalid' where id = p_tech;
    return 'retired';
  end if;
  delete from technicians where id = p_tech;
  return 'deleted';
end $$;

revoke execute on function remove_technician(uuid) from public, anon, authenticated;
grant execute on function remove_technician(uuid) to authenticated;
