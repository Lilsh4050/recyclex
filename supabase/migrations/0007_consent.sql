-- Record of which draft documents a person agreed to, and when. Written only by the triggers below.
create table consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  document text not null check (document in ('terms','privacy','center-agreement','technician-terms')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, document, version)
);
alter table consents enable row level security;
revoke all on consents from anon, authenticated;
grant select on consents to authenticated;
create policy consents_read on consents for select to authenticated using (user_id = auth.uid() or is_platform_admin());

create function record_signup_consent() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v text := new.raw_user_meta_data->>'terms_version';
begin
  if v ~ '^\d{4}-\d{2}-\d{2}$' then
    insert into consents (user_id, document, version)
      select new.id, d, v from unnest(array['terms','privacy']
        || case when new.raw_user_meta_data->>'role' = 'center_admin' then array['center-agreement'] else array[]::text[] end) d;
  end if;
  return new;
end $$;
create trigger on_auth_user_consent after insert on auth.users for each row execute function record_signup_consent();

-- Accepting a technician invitation links a login to the technician row; the screen shows the terms beside the button.
create function record_technician_consent() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.user_id is not null and old.user_id is distinct from new.user_id then
    insert into consents (user_id, document, version) values (new.user_id, 'technician-terms', '2026-12-17')
      on conflict do nothing;
  end if;
  return new;
end $$;
create trigger on_technician_consent after update of user_id on technicians for each row execute function record_technician_consent();

revoke execute on function record_signup_consent(), record_technician_consent() from public, anon, authenticated;
