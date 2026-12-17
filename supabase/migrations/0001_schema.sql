create extension if not exists btree_gist;

create type user_role as enum ('customer','center_admin','technician','platform_admin');
create type verification_status as enum ('pending','verified','rejected');
create type request_status as enum ('waiting_quotes','quotes_received','center_selected','technician_assigned','on_the_way','work_started','completed','closed','cancelled');
create type quote_status as enum ('submitted','selected','not_selected');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  role user_role not null default 'customer',
  full_name text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now()
);

create table service_centers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references profiles,
  name text not null check (length(trim(name)) > 0),
  phone text not null,
  address text not null,
  pin text not null check (pin ~ '^[0-9]{6}$'),
  service_pins text[] not null check (cardinality(service_pins) > 0),
  categories text[] not null check (cardinality(categories) > 0),
  status verification_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table technicians (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null references service_centers,
  user_id uuid unique references profiles,
  email text not null unique,
  name text not null,
  phone text not null,
  categories text[] not null,
  work_start time not null default '09:00',
  work_end time not null default '18:00',
  work_days int[] not null default '{1,2,3,4,5,6}', -- ISO: 1 = Monday
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (work_end > work_start)
);

create table repair_requests (
  id uuid primary key default gen_random_uuid(),
  code bigint generated always as identity (start with 1001) unique,
  customer_id uuid not null references profiles,
  category text not null,
  brand text not null,
  model text,
  age_years numeric check (age_years >= 0),
  description text not null check (length(trim(description)) >= 10),
  locality text not null,
  pin text not null check (pin ~ '^[0-9]{6}$'),
  preferred_start timestamptz not null,
  preferred_end timestamptz not null,
  urgency text not null default 'normal' check (urgency in ('normal','urgent','emergency')),
  status request_status not null default 'waiting_quotes',
  selected_center_id uuid references service_centers,
  final_cost numeric check (final_cost >= 0),
  created_at timestamptz not null default now(),
  check (preferred_end > preferred_start)
);

-- Contact details live apart so that quoting centers never receive them.
create table request_private (
  request_id uuid primary key references repair_requests on delete cascade,
  contact_name text not null,
  phone text not null,
  email text not null,
  address text not null
);

create table request_broadcasts (
  request_id uuid not null references repair_requests on delete cascade,
  center_id uuid not null references service_centers,
  created_at timestamptz not null default now(),
  primary key (request_id, center_id)
);

create table service_quotations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references repair_requests on delete cascade,
  center_id uuid not null references service_centers,
  repair_cost numeric not null check (repair_cost >= 0),
  inspection_charge numeric not null default 0 check (inspection_charge >= 0),
  starts_at timestamptz not null,
  duration_min int not null check (duration_min between 15 and 480),
  warranty text,
  notes text,
  status quote_status not null default 'submitted',
  created_at timestamptz not null default now(),
  unique (request_id, center_id)
);
create unique index one_selected_quote on service_quotations (request_id) where status = 'selected';

create table technician_assignments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references repair_requests on delete cascade,
  technician_id uuid not null references technicians,
  during tstzrange not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint no_technician_overlap exclude using gist (technician_id with =, during with &&) where (active)
);
create unique index one_active_assignment on technician_assignments (request_id) where active;

create table job_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references repair_requests on delete cascade,
  status request_status not null,
  changed_by uuid references profiles,
  created_at timestamptz not null default now()
);

-- Start-of-work code, shown only to the customer (no SMS provider needed).
create table job_otps (
  request_id uuid primary key references repair_requests on delete cascade,
  code text not null,
  attempts int not null default 0
);

create table cost_approvals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references repair_requests on delete cascade,
  extra_amount numeric not null check (extra_amount > 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create table customer_ratings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references repair_requests,
  customer_id uuid not null references profiles,
  center_id uuid not null references service_centers,
  technician_id uuid not null references technicians,
  technician_score int not null check (technician_score between 1 and 5),
  center_score int not null check (center_score between 1 and 5),
  review text,
  created_at timestamptz not null default now()
);

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  request_id uuid references repair_requests on delete cascade,
  message text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index on repair_requests (customer_id);
create index on request_broadcasts (center_id);
create index on service_quotations (center_id);
create index on technician_assignments (technician_id);
create index on notifications (user_id, created_at desc);
create index on service_centers using gin (service_pins);
