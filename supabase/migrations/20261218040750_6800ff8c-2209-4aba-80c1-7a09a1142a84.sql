-- =====================================================================
-- Sevanya Build 1: secure backend foundation
-- =====================================================================
create extension if not exists btree_gist with schema extensions;

create schema if not exists app_security;
revoke all on schema app_security from public;
grant usage on schema app_security to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.app_role as enum ('patient', 'doctor', 'operations_staff', 'management', 'administrator');
create type public.appointment_status as enum ('scheduled', 'confirmed', 'checked_in', 'waiting', 'in_consultation', 'completed', 'cancelled', 'no_show');
create type public.call_status as enum ('ringing', 'ai', 'human', 'transfer', 'callback', 'completed', 'missed');
create type public.routing_mode as enum ('hybrid', 'ai', 'human');
create type public.callback_status as enum ('pending', 'assigned', 'resolved', 'cancelled');
create type public.call_outcome as enum ('resolved_by_ai', 'resolved_by_staff', 'transferred', 'callback_scheduled', 'missed');
create type public.enquiry_category as enum ('hours', 'booking', 'staff_handover', 'callback', 'general');

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name text not null check (length(btrim(name)) between 1 and 120),
  is_fictional boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.organizations.is_fictional is 'True when the organisation holds fictional sample data only.';

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  phone text check (phone is null or length(phone) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null default 'patient',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, profile_id)
);
create index organization_memberships_profile_idx on public.organization_memberships (profile_id);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name),
  unique (organization_id, code)
);

create table public.practitioners (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  department_id uuid not null,
  profile_id uuid references public.profiles (id) on delete set null,
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  specialty text not null check (length(btrim(specialty)) between 1 and 120),
  consultation_duration_minutes integer not null default 30 check (consultation_duration_minutes between 5 and 240),
  is_bookable boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, department_id) references public.departments (organization_id, id)
);
create index practitioners_department_idx on public.practitioners (organization_id, department_id);
create unique index practitioners_profile_unique on public.practitioners (organization_id, profile_id) where profile_id is not null;
create index practitioners_profile_idx on public.practitioners (profile_id);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  medical_record_number text not null check (length(btrim(medical_record_number)) between 1 and 40),
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  dob date not null check (dob >= date '1900-01-01'),
  gender text check (gender is null or length(gender) <= 20),
  phone text check (phone is null or length(phone) <= 40),
  email text check (email is null or length(email) <= 254),
  allergies text[] not null default '{}',
  blood_group text check (blood_group is null or length(blood_group) <= 5),
  registration_status text not null default 'Pending' check (registration_status in ('Complete', 'Pending', 'Not started')),
  primary_practitioner_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, medical_record_number),
  foreign key (organization_id, primary_practitioner_id) references public.practitioners (organization_id, id) on delete set null (primary_practitioner_id)
);
create unique index patients_profile_unique on public.patients (organization_id, profile_id) where profile_id is not null;
create index patients_profile_idx on public.patients (profile_id);
create index patients_primary_practitioner_idx on public.patients (organization_id, primary_practitioner_id);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  role public.app_role not null,
  patient_id uuid,
  practitioner_id uuid,
  token_hash text not null unique,
  invited_by uuid,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, patient_id) references public.patients (organization_id, id) on delete cascade,
  foreign key (organization_id, practitioner_id) references public.practitioners (organization_id, id) on delete cascade,
  constraint invitation_patient_link check ((role = 'patient') = (patient_id is not null)),
  constraint invitation_practitioner_link check ((role = 'doctor') = (practitioner_id is not null))
);
create index organization_invitations_org_idx on public.organization_invitations (organization_id, created_at desc);
create index organization_invitations_patient_idx on public.organization_invitations (organization_id, patient_id);
create index organization_invitations_practitioner_idx on public.organization_invitations (organization_id, practitioner_id);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  patient_id uuid not null,
  practitioner_id uuid not null,
  department_id uuid not null,
  time_range tstzrange not null,
  starts_at timestamptz generated always as (lower(time_range)) stored,
  ends_at timestamptz generated always as (upper(time_range)) stored,
  appointment_type text not null check (length(btrim(appointment_type)) between 1 and 120),
  status public.appointment_status not null default 'scheduled',
  location text not null default 'Room to be assigned' check (length(location) <= 120),
  queue_token text check (queue_token is null or length(queue_token) <= 12),
  wait_minutes integer check (wait_minutes is null or wait_minutes between 0 and 1440),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, patient_id) references public.patients (organization_id, id) on delete cascade,
  foreign key (organization_id, practitioner_id) references public.practitioners (organization_id, id),
  foreign key (organization_id, department_id) references public.departments (organization_id, id),
  constraint appointment_valid_range check (
    not isempty(time_range) and lower_inc(time_range) and not upper_inc(time_range)
    and lower(time_range) is not null and upper(time_range) is not null
    and isfinite(lower(time_range)) and isfinite(upper(time_range))
    and upper(time_range) - lower(time_range) between interval '5 minutes' and interval '4 hours'
  ),
  constraint no_overlapping_practitioner_slots exclude using gist (practitioner_id with =, time_range with &&)
    where (status not in ('cancelled', 'no_show')),
  constraint no_overlapping_patient_slots exclude using gist (patient_id with =, time_range with &&)
    where (status not in ('cancelled', 'no_show'))
);
create index appointments_org_start_idx on public.appointments (organization_id, starts_at);
create index appointments_patient_idx on public.appointments (organization_id, patient_id);
create index appointments_practitioner_idx on public.appointments (organization_id, practitioner_id);
create index appointments_department_idx on public.appointments (organization_id, department_id);

create table public.clinic_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  clinic_name text not null check (length(btrim(clinic_name)) between 1 and 80),
  timezone text not null default 'Asia/Kolkata',
  opens_at time not null default '09:00',
  closes_at time not null default '17:00',
  working_days smallint[] not null default '{1,2,3,4,5}',
  supported_languages text[] not null default '{English,Telugu,Hindi}',
  default_language text not null default 'English',
  greetings jsonb not null default '{"English": "", "Telugu": "", "Hindi": ""}'::jsonb,
  routing_mode public.routing_mode not null default 'hybrid',
  overflow_timeout_seconds integer not null default 25,
  overflow_enabled boolean not null default true,
  after_hours_enabled boolean not null default true,
  language_switch_enabled boolean not null default true,
  staff_handover_enabled boolean not null default true,
  callback_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint clinic_valid_time_window check (opens_at < closes_at),
  constraint clinic_valid_timeout check (overflow_timeout_seconds between 5 and 120),
  constraint clinic_valid_working_days check (cardinality(working_days) between 1 and 7 and working_days <@ array[0,1,2,3,4,5,6]::smallint[]),
  constraint clinic_valid_languages check (
    cardinality(supported_languages) between 1 and 3
    and supported_languages <@ array['English','Telugu','Hindi']::text[]
    and default_language = any (supported_languages)
  ),
  constraint clinic_valid_greetings check (jsonb_typeof(greetings) = 'object' and length(greetings::text) <= 2000)
);

create table public.call_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  caller_phone_masked text check (caller_phone_masked is null or length(caller_phone_masked) <= 30),
  language text not null default 'English' check (language in ('English', 'Telugu', 'Hindi')),
  status public.call_status not null default 'ringing',
  routing_mode public.routing_mode not null default 'hybrid',
  scenario text not null default 'normal' check (scenario in ('normal', 'busy', 'closed')),
  enquiry_category public.enquiry_category not null default 'general',
  outcome public.call_outcome,
  handover_requested boolean not null default false,
  handover_reason text check (handover_reason is null or length(handover_reason) <= 200),
  handover_notes text check (handover_notes is null or length(handover_notes) <= 1000),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (organization_id, id),
  constraint call_valid_end check (ended_at is null or ended_at >= started_at)
);
create index call_history_org_started_idx on public.call_history (organization_id, started_at desc);

create table public.callback_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid,
  caller_name text not null check (length(btrim(caller_name)) between 1 and 120),
  caller_phone text not null check (length(btrim(caller_phone)) between 3 and 40),
  language text not null default 'English' check (language in ('English', 'Telugu', 'Hindi')),
  preferred_time_window text check (preferred_time_window is null or length(preferred_time_window) <= 120),
  reason text check (reason is null or length(reason) <= 500),
  status public.callback_status not null default 'pending',
  assigned_to uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  resolution_notes text check (resolution_notes is null or length(resolution_notes) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (organization_id, call_id) references public.call_history (organization_id, id) on delete set null (call_id)
);
create index callback_requests_org_idx on public.callback_requests (organization_id, status, created_at desc);
create index callback_requests_call_idx on public.callback_requests (organization_id, call_id);
create index callback_requests_assigned_idx on public.callback_requests (assigned_to);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_profile_id uuid,
  actor_role public.app_role,
  action text not null check (length(action) between 1 and 80),
  resource_type text not null check (length(resource_type) between 1 and 80),
  resource_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);

-- ---------------------------------------------------------------------
-- Least-privilege grants (default deny)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;

grant select on public.organizations, public.organization_memberships, public.departments, public.practitioners,
  public.patients, public.appointments, public.clinic_settings, public.audit_logs to authenticated;
grant select (id, email, full_name, phone, created_at, updated_at) on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant update (full_name, dob, gender, phone, email, allergies, blood_group, registration_status, primary_practitioner_id) on public.patients to authenticated;
grant update (clinic_name, timezone, opens_at, closes_at, working_days, supported_languages, default_language, greetings,
  routing_mode, overflow_timeout_seconds, overflow_enabled, after_hours_enabled, language_switch_enabled,
  staff_handover_enabled, callback_enabled) on public.clinic_settings to authenticated;
grant select (id, organization_id, email, role, patient_id, practitioner_id, invited_by, expires_at, accepted_at, revoked_at, created_at)
  on public.organization_invitations to authenticated;
grant select on public.call_history, public.callback_requests to authenticated;
grant insert (organization_id, caller_phone_masked, language, status, routing_mode, scenario, enquiry_category, outcome,
  handover_requested, handover_reason, handover_notes, duration_seconds, started_at, ended_at) on public.call_history to authenticated;
grant update (language, status, enquiry_category, outcome, handover_requested, handover_reason, handover_notes, duration_seconds, ended_at)
  on public.call_history to authenticated;
grant insert (organization_id, call_id, caller_name, caller_phone, language, preferred_time_window, reason) on public.callback_requests to authenticated;
grant update (status, assigned_to, resolved_at, resolution_notes, preferred_time_window, reason) on public.callback_requests to authenticated;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.departments enable row level security;
alter table public.practitioners enable row level security;
alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.clinic_settings enable row level security;
alter table public.call_history enable row level security;
alter table public.callback_requests enable row level security;
alter table public.audit_logs enable row level security;

-- ---------------------------------------------------------------------
-- Private helper functions (schema not exposed through the Data API)
-- ---------------------------------------------------------------------
create function app_security.current_org_role(p_org uuid)
returns public.app_role language sql stable security definer set search_path = '' as $$
  select m.role from public.organization_memberships m
  where m.organization_id = p_org and m.profile_id = (select auth.uid()) and m.is_active
$$;

create function app_security.has_org_role(p_org uuid, p_roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select m.role = any (p_roles) from public.organization_memberships m
    where m.organization_id = p_org and m.profile_id = (select auth.uid()) and m.is_active
  ), false)
$$;

create function app_security.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.profile_id = (select auth.uid()) and m.is_active
  )
$$;

create function app_security.is_admin_of_profile(p_profile uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships target
    join public.organization_memberships mine on mine.organization_id = target.organization_id
    where target.profile_id = p_profile and mine.profile_id = (select auth.uid())
      and mine.is_active and mine.role = 'administrator'
  )
$$;

create function app_security.is_my_patient(p_org uuid, p_patient uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_security.has_org_role(p_org, array['patient']::public.app_role[]) and exists (
    select 1 from public.patients p
    where p.id = p_patient and p.organization_id = p_org and p.profile_id = (select auth.uid())
  )
$$;

create function app_security.is_my_practitioner(p_org uuid, p_practitioner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_security.has_org_role(p_org, array['doctor']::public.app_role[]) and exists (
    select 1 from public.practitioners pr
    where pr.id = p_practitioner and pr.organization_id = p_org and pr.profile_id = (select auth.uid()) and pr.is_active
  )
$$;

create function app_security.doctor_has_patient(p_org uuid, p_patient uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_security.has_org_role(p_org, array['doctor']::public.app_role[]) and exists (
    select 1 from public.practitioners pr
    where pr.organization_id = p_org and pr.profile_id = (select auth.uid()) and pr.is_active
      and (
        exists (select 1 from public.appointments a
                where a.organization_id = p_org and a.patient_id = p_patient
                  and a.practitioner_id = pr.id and a.status <> 'cancelled')
        or exists (select 1 from public.patients p
                   where p.id = p_patient and p.organization_id = p_org and p.primary_practitioner_id = pr.id)
      )
  )
$$;

create function app_security.log_audit(p_org uuid, p_action text, p_resource_type text, p_resource_id text, p_metadata jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (organization_id, actor_profile_id, actor_role, action, resource_type, resource_id, metadata)
  values (p_org, auth.uid(), app_security.current_org_role(p_org), p_action, p_resource_type, p_resource_id, coalesce(p_metadata, '{}'::jsonb));
end $$;

create function app_security.valid_appointment_transition(p_from public.appointment_status, p_to public.appointment_status)
returns boolean language sql immutable set search_path = '' as $$
  select case p_from
    when 'scheduled' then p_to in ('confirmed', 'checked_in', 'cancelled', 'no_show')
    when 'confirmed' then p_to in ('checked_in', 'cancelled', 'no_show')
    when 'checked_in' then p_to in ('waiting', 'in_consultation', 'cancelled')
    when 'waiting' then p_to in ('in_consultation', 'cancelled', 'no_show')
    when 'in_consultation' then p_to in ('completed')
    else false
  end
$$;

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
create function app_security.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function app_security.prevent_identity_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id then
    raise exception 'Record identity and organisation cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;

create function app_security.enforce_appointment_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.patient_id is distinct from old.patient_id then
    raise exception 'An appointment cannot be moved to another patient' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not app_security.valid_appointment_transition(old.status, new.status) then
    raise exception 'Appointment cannot move from % to %', old.status, new.status using errcode = '22023';
  end if;
  return new;
end $$;

create function app_security.validate_clinic_settings()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;

create function app_security.audit_clinic_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_security.log_audit(new.organization_id, 'clinic_settings.updated', 'clinic_settings', new.id::text, '{}'::jsonb);
  return new;
end $$;

create function app_security.validate_callback_assignee()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_to is not null and not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = new.organization_id and m.profile_id = new.assigned_to
      and m.is_active and m.role in ('operations_staff', 'administrator')
  ) then
    raise exception 'Callbacks can only be assigned to operations staff of the same organisation' using errcode = '22023';
  end if;
  return new;
end $$;

create function app_security.protect_audit_logs()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old; -- the whole organisation is being removed
  end if;
  raise exception 'Audit records are append-only' using errcode = '42501';
end $$;

create function app_security.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Only a display name is read from sign-up metadata. Roles and organisations never come from it.
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'User'), 120)
  )
  on conflict (id) do nothing;
  return new;
end $$;

create function app_security.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger organizations_touch before update on public.organizations for each row execute function app_security.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function app_security.touch_updated_at();
create trigger memberships_touch before update on public.organization_memberships for each row execute function app_security.touch_updated_at();
create trigger patients_touch before update on public.patients for each row execute function app_security.touch_updated_at();
create trigger appointments_touch before update on public.appointments for each row execute function app_security.touch_updated_at();
create trigger clinic_settings_touch before update on public.clinic_settings for each row execute function app_security.touch_updated_at();

create trigger memberships_identity before update on public.organization_memberships for each row execute function app_security.prevent_identity_change();
create trigger departments_identity before update on public.departments for each row execute function app_security.prevent_identity_change();
create trigger practitioners_identity before update on public.practitioners for each row execute function app_security.prevent_identity_change();
create trigger patients_identity before update on public.patients for each row execute function app_security.prevent_identity_change();
create trigger appointments_identity before update on public.appointments for each row execute function app_security.prevent_identity_change();
create trigger clinic_settings_identity before update on public.clinic_settings for each row execute function app_security.prevent_identity_change();
create trigger call_history_identity before update on public.call_history for each row execute function app_security.prevent_identity_change();
create trigger callback_requests_identity before update on public.callback_requests for each row execute function app_security.prevent_identity_change();
create trigger invitations_identity before update on public.organization_invitations for each row execute function app_security.prevent_identity_change();

create trigger appointments_fsm before update on public.appointments for each row execute function app_security.enforce_appointment_update();
create trigger clinic_settings_validate before insert or update on public.clinic_settings for each row execute function app_security.validate_clinic_settings();
create trigger clinic_settings_audit after update on public.clinic_settings for each row execute function app_security.audit_clinic_settings();
create trigger callback_requests_assignee before insert or update on public.callback_requests for each row execute function app_security.validate_callback_assignee();
create trigger audit_logs_immutable before update or delete on public.audit_logs for each row execute function app_security.protect_audit_logs();
create trigger audit_logs_no_truncate before truncate on public.audit_logs for each statement execute function app_security.protect_audit_logs();

create trigger on_auth_user_created after insert on auth.users for each row execute function app_security.handle_new_user();
create trigger on_auth_user_email_changed after update of email on auth.users for each row
  when (old.email is distinct from new.email) execute function app_security.handle_user_email_change();

-- ---------------------------------------------------------------------
-- Trusted operations
-- ---------------------------------------------------------------------
create function app_security.book_appointment(p_org uuid, p_patient uuid, p_practitioner uuid, p_start timestamptz, p_type text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role;
  v_dept uuid;
  v_minutes integer;
  v_clinic public.clinic_settings;
  v_start timestamptz := date_trunc('minute', p_start);
  v_local timestamp;
  v_local_end timestamp;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to book an appointment' using errcode = '42501'; end if;
  v_role := app_security.current_org_role(p_org);
  if v_role is null then raise exception 'You are not allowed to book for this patient' using errcode = '42501'; end if;
  if v_role = 'patient' then
    if not app_security.is_my_patient(p_org, p_patient) then
      raise exception 'You are not allowed to book for this patient' using errcode = '42501';
    end if;
  elsif v_role not in ('operations_staff', 'administrator') then
    raise exception 'You are not allowed to book for this patient' using errcode = '42501';
  end if;

  if v_start is null or v_start <= now() or v_start > now() + interval '365 days' then
    raise exception 'Choose a start time in the next 12 months' using errcode = '22023';
  end if;
  if p_type is null or length(btrim(p_type)) not between 1 and 120 then
    raise exception 'Appointment type is required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.patients p where p.id = p_patient and p.organization_id = p_org) then
    raise exception 'Patient not found in this organisation' using errcode = '22023';
  end if;

  select pr.department_id, pr.consultation_duration_minutes into v_dept, v_minutes
  from public.practitioners pr
  where pr.id = p_practitioner and pr.organization_id = p_org and pr.is_active and pr.is_bookable;
  if not found then raise exception 'This practitioner is not available for booking' using errcode = '22023'; end if;

  select * into v_clinic from public.clinic_settings c where c.organization_id = p_org;
  if not found then raise exception 'Clinic hours are not configured' using errcode = '22023'; end if;

  v_local := v_start at time zone v_clinic.timezone;
  v_local_end := v_local + make_interval(mins => v_minutes);
  if not (extract(dow from v_local)::smallint = any (v_clinic.working_days)) then
    raise exception 'The clinic is closed on that day' using errcode = '22023';
  end if;
  if v_local::time < v_clinic.opens_at or v_local_end::date <> v_local::date or v_local_end::time > v_clinic.closes_at then
    raise exception 'That time is outside clinic working hours' using errcode = '22023';
  end if;

  begin
    insert into public.appointments (organization_id, patient_id, practitioner_id, department_id, time_range, appointment_type, status, created_by)
    values (p_org, p_patient, p_practitioner, v_dept,
            tstzrange(v_start, v_start + make_interval(mins => v_minutes), '[)'), btrim(p_type), 'scheduled', v_uid)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'That time is no longer available' using errcode = '23P01';
  end;

  perform app_security.log_audit(p_org, 'appointment.booked', 'appointment', v_id::text,
    jsonb_build_object('practitioner_id', p_practitioner, 'starts_at', v_start));
  return v_id;
end $$;

create function app_security.transition_appointment(p_appointment uuid, p_status public.appointment_status)
returns public.appointment_status language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_appt public.appointments;
  v_role public.app_role;
  v_allowed boolean := false;
begin
  if v_uid is null then raise exception 'Sign in to update an appointment' using errcode = '42501'; end if;
  select * into v_appt from public.appointments a where a.id = p_appointment for update;
  if found then v_role := app_security.current_org_role(v_appt.organization_id); end if;
  if v_role in ('operations_staff', 'administrator') then
    v_allowed := true;
  elsif v_role = 'patient' and app_security.is_my_patient(v_appt.organization_id, v_appt.patient_id) then
    v_allowed := (v_appt.status = 'scheduled' and p_status = 'confirmed')
      or (v_appt.status in ('scheduled', 'confirmed') and p_status = 'cancelled');
  elsif v_role = 'doctor' and app_security.is_my_practitioner(v_appt.organization_id, v_appt.practitioner_id) then
    v_allowed := (v_appt.status in ('checked_in', 'waiting') and p_status = 'in_consultation')
      or (v_appt.status = 'in_consultation' and p_status = 'completed');
  end if;
  if not coalesce(v_allowed, false) then
    raise exception 'You are not allowed to make this change' using errcode = '42501';
  end if;
  if not app_security.valid_appointment_transition(v_appt.status, p_status) then
    raise exception 'Appointment cannot move from % to %', v_appt.status, p_status using errcode = '22023';
  end if;
  update public.appointments set status = p_status where id = p_appointment;
  perform app_security.log_audit(v_appt.organization_id, 'appointment.status_changed', 'appointment', p_appointment::text,
    jsonb_build_object('from', v_appt.status, 'to', p_status));
  return p_status;
end $$;

create function app_security.create_invitation(p_org uuid, p_email text, p_role public.app_role, p_patient uuid default null, p_practitioner uuid default null)
returns table (invitation_id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to invite people' using errcode = '42501'; end if;
  v_role := app_security.current_org_role(p_org);
  if not (v_role = 'administrator' or (v_role = 'operations_staff' and p_role = 'patient')) or v_role is null then
    raise exception 'You are not allowed to send this invitation' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if p_role = 'patient' then
    if p_practitioner is not null or not exists (select 1 from public.patients p where p.id = p_patient and p.organization_id = p_org and p.profile_id is null) then
      raise exception 'Choose a patient record that has no account linked yet' using errcode = '22023';
    end if;
  elsif p_role = 'doctor' then
    if p_patient is not null or not exists (select 1 from public.practitioners pr where pr.id = p_practitioner and pr.organization_id = p_org and pr.profile_id is null) then
      raise exception 'Choose a practitioner record that has no account linked yet' using errcode = '22023';
    end if;
  elsif p_patient is not null or p_practitioner is not null then
    raise exception 'Only patient and doctor invitations link to a record' using errcode = '22023';
  end if;

  update public.organization_invitations i set revoked_at = now()
  where i.organization_id = p_org and i.email = v_email and i.accepted_at is null and i.revoked_at is null;

  insert into public.organization_invitations (organization_id, email, role, patient_id, practitioner_id, token_hash, invited_by, expires_at)
  values (p_org, v_email, p_role, p_patient, p_practitioner, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid, now() + interval '48 hours')
  returning id into v_id;

  perform app_security.log_audit(p_org, 'invitation.created', 'invitation', v_id::text, jsonb_build_object('role', p_role));
  return query select v_id, v_token;
end $$;

create function app_security.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.organization_invitations;
begin
  if v_uid is null then raise exception 'Sign in to accept an invitation' using errcode = '42501'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;

  select * into v_inv from public.organization_invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;

  if not found or v_email is null or v_inv.email <> v_email
     or v_inv.accepted_at is not null or v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'This invitation is not valid for your account or has expired' using errcode = '42501';
  end if;
  if exists (select 1 from public.organization_memberships m where m.organization_id = v_inv.organization_id and m.profile_id = v_uid) then
    raise exception 'You already belong to this organisation' using errcode = '22023';
  end if;

  if v_inv.role = 'patient' then
    update public.patients set profile_id = v_uid
    where id = v_inv.patient_id and organization_id = v_inv.organization_id and profile_id is null;
    if not found then raise exception 'This invitation is not valid for your account or has expired' using errcode = '42501'; end if;
  elsif v_inv.role = 'doctor' then
    update public.practitioners set profile_id = v_uid
    where id = v_inv.practitioner_id and organization_id = v_inv.organization_id and profile_id is null;
    if not found then raise exception 'This invitation is not valid for your account or has expired' using errcode = '42501'; end if;
  end if;

  insert into public.organization_memberships (organization_id, profile_id, role) values (v_inv.organization_id, v_uid, v_inv.role);
  update public.organization_invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  perform app_security.log_audit(v_inv.organization_id, 'invitation.accepted', 'invitation', v_inv.id::text, jsonb_build_object('role', v_inv.role));
  return v_inv.organization_id;
end $$;

create function app_security.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_inv public.organization_invitations; v_role public.app_role;
begin
  select * into v_inv from public.organization_invitations i where i.id = p_invitation for update;
  if found then v_role := app_security.current_org_role(v_inv.organization_id); end if;
  if v_role is null or not (v_role = 'administrator' or (v_role = 'operations_staff' and v_inv.role = 'patient')) then
    raise exception 'You are not allowed to revoke this invitation' using errcode = '42501';
  end if;
  if v_inv.accepted_at is not null then raise exception 'This invitation was already accepted' using errcode = '22023'; end if;
  update public.organization_invitations set revoked_at = coalesce(revoked_at, now()) where id = p_invitation;
  perform app_security.log_audit(v_inv.organization_id, 'invitation.revoked', 'invitation', p_invitation::text, '{}'::jsonb);
end $$;

create function app_security.set_membership(p_membership uuid, p_role public.app_role, p_is_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_m public.organization_memberships;
begin
  select * into v_m from public.organization_memberships m where m.id = p_membership for update;
  if v_uid is null or not found or not app_security.has_org_role(v_m.organization_id, array['administrator']::public.app_role[]) then
    raise exception 'You are not allowed to change this membership' using errcode = '42501';
  end if;
  if v_m.profile_id = v_uid then
    raise exception 'You cannot change your own role or access' using errcode = '42501';
  end if;
  if p_role is null or p_is_active is null then raise exception 'Role and status are required' using errcode = '22023'; end if;
  if p_role <> v_m.role and (p_role in ('patient', 'doctor') or v_m.role in ('patient', 'doctor')) then
    raise exception 'Patient and doctor roles are linked to a record and can only be given by invitation' using errcode = '22023';
  end if;
  update public.organization_memberships set role = p_role, is_active = p_is_active where id = p_membership;
  perform app_security.log_audit(v_m.organization_id, 'membership.updated', 'membership', p_membership::text,
    jsonb_build_object('from_role', v_m.role, 'to_role', p_role, 'is_active', p_is_active));
end $$;

create function app_security.list_patient_directory(p_org uuid)
returns table (id uuid, medical_record_number text, full_name text, dob date, phone text, email text, registration_status text, has_account boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.medical_record_number, p.full_name, p.dob, p.phone, p.email, p.registration_status, p.profile_id is not null
  from public.patients p
  where p.organization_id = p_org
    and app_security.has_org_role(p_org, array['operations_staff', 'administrator']::public.app_role[])
  order by p.full_name
$$;

create function app_security.register_patient(p_org uuid, p_mrn text, p_full_name text, p_dob date, p_gender text, p_phone text, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app_security.has_org_role(p_org, array['operations_staff', 'administrator']::public.app_role[]) then
    raise exception 'You are not allowed to register patients' using errcode = '42501';
  end if;
  insert into public.patients (organization_id, medical_record_number, full_name, dob, gender, phone, email)
  values (p_org, btrim(p_mrn), btrim(p_full_name), p_dob, nullif(btrim(p_gender), ''), nullif(btrim(p_phone), ''), nullif(lower(btrim(p_email)), ''))
  returning id into v_id;
  perform app_security.log_audit(p_org, 'patient.registered', 'patient', v_id::text, '{}'::jsonb);
  return v_id;
end $$;

create function app_security.get_management_analytics(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_security.has_org_role(p_org, array['management', 'administrator']::public.app_role[]) then
    raise exception 'You are not allowed to view analytics' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'appointments_total', (select count(*) from public.appointments a where a.organization_id = p_org),
    'appointments_by_status', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
      from (select a.status, count(*) n from public.appointments a where a.organization_id = p_org group by a.status) s),
    'no_show_rate_percent', (select coalesce(round(100.0 * count(*) filter (where a.status = 'no_show') / nullif(count(*) filter (where a.status in ('completed', 'no_show')), 0), 1), 0)
      from public.appointments a where a.organization_id = p_org),
    'average_wait_minutes', (select coalesce(round(avg(a.wait_minutes), 1), 0) from public.appointments a where a.organization_id = p_org and a.wait_minutes is not null),
    'registered_patients', (select count(*) from public.patients p where p.organization_id = p_org),
    'active_practitioners', (select count(*) from public.practitioners pr where pr.organization_id = p_org and pr.is_active),
    'calls_total', (select count(*) from public.call_history c where c.organization_id = p_org),
    'calls_by_outcome', (select coalesce(jsonb_object_agg(s.outcome, s.n), '{}'::jsonb)
      from (select coalesce(c.outcome::text, 'in_progress') outcome, count(*) n from public.call_history c where c.organization_id = p_org group by 1) s),
    'open_callbacks', (select count(*) from public.callback_requests cb where cb.organization_id = p_org and cb.status in ('pending', 'assigned'))
  );
end $$;

-- Run by the project owner only (SQL editor). Never reachable from the app.
create function app_security.provision_initial_administrator(p_org_slug text, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_user uuid; v_id uuid;
begin
  select o.id into v_org from public.organizations o where o.slug = p_org_slug;
  if not found then raise exception 'Organisation % not found', p_org_slug; end if;
  if exists (select 1 from public.organization_memberships m where m.organization_id = v_org and m.role = 'administrator' and m.is_active) then
    raise exception 'This organisation already has an administrator; use an invitation instead';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null;
  if not found then raise exception 'No confirmed account exists for %; sign up and confirm the email first', p_email; end if;
  insert into public.organization_memberships (organization_id, profile_id, role, is_active)
  values (v_org, v_user, 'administrator', true)
  on conflict (organization_id, profile_id) do update set role = 'administrator', is_active = true
  returning id into v_id;
  insert into public.audit_logs (organization_id, actor_profile_id, actor_role, action, resource_type, resource_id, metadata)
  values (v_org, null, null, 'administrator.provisioned', 'membership', v_id::text, jsonb_build_object('profile_id', v_user));
  return v_id;
end $$;

-- Lock every private function, then open only what signed-in users need.
revoke all on all functions in schema app_security from public, anon, authenticated;
grant execute on all functions in schema app_security to service_role;
grant execute on function
  app_security.current_org_role(uuid),
  app_security.has_org_role(uuid, public.app_role[]),
  app_security.is_org_member(uuid),
  app_security.is_admin_of_profile(uuid),
  app_security.is_my_patient(uuid, uuid),
  app_security.is_my_practitioner(uuid, uuid),
  app_security.doctor_has_patient(uuid, uuid),
  app_security.book_appointment(uuid, uuid, uuid, timestamptz, text),
  app_security.transition_appointment(uuid, public.appointment_status),
  app_security.create_invitation(uuid, text, public.app_role, uuid, uuid),
  app_security.accept_invitation(text),
  app_security.revoke_invitation(uuid),
  app_security.set_membership(uuid, public.app_role, boolean),
  app_security.list_patient_directory(uuid),
  app_security.register_patient(uuid, text, text, date, text, text, text),
  app_security.get_management_analytics(uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- Public entry points (run as the caller; all checks happen in the private functions)
-- ---------------------------------------------------------------------
create function public.book_appointment(p_organization_id uuid, p_patient_id uuid, p_practitioner_id uuid, p_start_time timestamptz, p_appointment_type text)
returns uuid language sql set search_path = '' as $$ select app_security.book_appointment(p_organization_id, p_patient_id, p_practitioner_id, p_start_time, p_appointment_type) $$;

create function public.transition_appointment(p_appointment_id uuid, p_status public.appointment_status)
returns public.appointment_status language sql set search_path = '' as $$ select app_security.transition_appointment(p_appointment_id, p_status) $$;

create function public.create_invitation(p_organization_id uuid, p_email text, p_role public.app_role, p_patient_id uuid default null, p_practitioner_id uuid default null)
returns table (invitation_id uuid, token text) language sql set search_path = '' as $$ select * from app_security.create_invitation(p_organization_id, p_email, p_role, p_patient_id, p_practitioner_id) $$;

create function public.accept_invitation(p_token text)
returns uuid language sql set search_path = '' as $$ select app_security.accept_invitation(p_token) $$;

create function public.revoke_invitation(p_invitation_id uuid)
returns void language sql set search_path = '' as $$ select app_security.revoke_invitation(p_invitation_id) $$;

create function public.set_membership(p_membership_id uuid, p_role public.app_role, p_is_active boolean)
returns void language sql set search_path = '' as $$ select app_security.set_membership(p_membership_id, p_role, p_is_active) $$;

create function public.list_patient_directory(p_organization_id uuid)
returns table (id uuid, medical_record_number text, full_name text, dob date, phone text, email text, registration_status text, has_account boolean)
language sql stable set search_path = '' as $$ select * from app_security.list_patient_directory(p_organization_id) $$;

create function public.register_patient(p_organization_id uuid, p_medical_record_number text, p_full_name text, p_dob date, p_gender text default null, p_phone text default null, p_email text default null)
returns uuid language sql set search_path = '' as $$ select app_security.register_patient(p_organization_id, p_medical_record_number, p_full_name, p_dob, p_gender, p_phone, p_email) $$;

create function public.get_management_analytics(p_organization_id uuid)
returns jsonb language sql stable set search_path = '' as $$ select app_security.get_management_analytics(p_organization_id) $$;

create function public.my_org_role(p_organization_id uuid)
returns public.app_role language sql stable set search_path = '' as $$ select app_security.current_org_role(p_organization_id) $$;

revoke all on function
  public.book_appointment(uuid, uuid, uuid, timestamptz, text),
  public.transition_appointment(uuid, public.appointment_status),
  public.create_invitation(uuid, text, public.app_role, uuid, uuid),
  public.accept_invitation(text),
  public.revoke_invitation(uuid),
  public.set_membership(uuid, public.app_role, boolean),
  public.list_patient_directory(uuid),
  public.register_patient(uuid, text, text, date, text, text, text),
  public.get_management_analytics(uuid),
  public.my_org_role(uuid)
from public, anon;
grant execute on function
  public.book_appointment(uuid, uuid, uuid, timestamptz, text),
  public.transition_appointment(uuid, public.appointment_status),
  public.create_invitation(uuid, text, public.app_role, uuid, uuid),
  public.accept_invitation(text),
  public.revoke_invitation(uuid),
  public.set_membership(uuid, public.app_role, boolean),
  public.list_patient_directory(uuid),
  public.register_patient(uuid, text, text, date, text, text, text),
  public.get_management_analytics(uuid),
  public.my_org_role(uuid)
to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Row Level Security policies (signed-in users only; nothing for anon)
-- ---------------------------------------------------------------------
create policy "Members read their organisation" on public.organizations for select to authenticated
  using (app_security.is_org_member(id));

create policy "People read their own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "Administrators read member profiles" on public.profiles for select to authenticated
  using (app_security.is_admin_of_profile(id));
create policy "People update their own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "People read their own memberships" on public.organization_memberships for select to authenticated
  using (profile_id = (select auth.uid()));
create policy "Administrators read organisation memberships" on public.organization_memberships for select to authenticated
  using (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]));

create policy "Administrators read invitations" on public.organization_invitations for select to authenticated
  using (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]));
create policy "Operations staff read patient invitations" on public.organization_invitations for select to authenticated
  using (role = 'patient' and app_security.has_org_role(organization_id, array['operations_staff']::public.app_role[]));

create policy "Members read departments" on public.departments for select to authenticated
  using (app_security.is_org_member(organization_id));
create policy "Members read practitioners" on public.practitioners for select to authenticated
  using (app_security.is_org_member(organization_id));
create policy "Members read clinic settings" on public.clinic_settings for select to authenticated
  using (app_security.is_org_member(organization_id));
create policy "Administrators update clinic settings" on public.clinic_settings for update to authenticated
  using (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]))
  with check (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]));

create policy "Patients read their own record" on public.patients for select to authenticated
  using (profile_id = (select auth.uid()) and app_security.has_org_role(organization_id, array['patient']::public.app_role[]));
create policy "Doctors read assigned patients" on public.patients for select to authenticated
  using (app_security.doctor_has_patient(organization_id, id));
create policy "Administrators read organisation patients" on public.patients for select to authenticated
  using (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]));
create policy "Administrators update organisation patients" on public.patients for update to authenticated
  using (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]))
  with check (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]));

create policy "Patients read their own appointments" on public.appointments for select to authenticated
  using (app_security.is_my_patient(organization_id, patient_id));
create policy "Doctors read their own consultations" on public.appointments for select to authenticated
  using (app_security.is_my_practitioner(organization_id, practitioner_id));
create policy "Operations and administrators read organisation appointments" on public.appointments for select to authenticated
  using (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));

create policy "Operations and administrators read calls" on public.call_history for select to authenticated
  using (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));
create policy "Operations and administrators log calls" on public.call_history for insert to authenticated
  with check (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));
create policy "Operations and administrators update calls" on public.call_history for update to authenticated
  using (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]))
  with check (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));

create policy "Operations and administrators read callbacks" on public.callback_requests for select to authenticated
  using (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));
create policy "Operations and administrators create callbacks" on public.callback_requests for insert to authenticated
  with check (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));
create policy "Operations and administrators update callbacks" on public.callback_requests for update to authenticated
  using (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]))
  with check (app_security.has_org_role(organization_id, array['operations_staff', 'administrator']::public.app_role[]));

create policy "Administrators read the audit trail" on public.audit_logs for select to authenticated
  using (app_security.has_org_role(organization_id, array['administrator']::public.app_role[]));

-- ---------------------------------------------------------------------
-- Fictional seed data (no real people, no accounts, no credentials)
-- ---------------------------------------------------------------------
insert into public.organizations (id, slug, name, is_fictional) values
  ('10000000-0000-4000-8000-000000000001', 'northfield-demo', 'Northfield Health Network', true);

insert into public.clinic_settings (organization_id, clinic_name) values
  ('10000000-0000-4000-8000-000000000001', 'Northfield Hospital');

insert into public.departments (id, organization_id, name, code) values
  ('11000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'General Medicine', 'GEN'),
  ('11000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Cardiology', 'CAR'),
  ('11000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Orthopaedics', 'ORT'),
  ('11000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Paediatrics', 'PAE'),
  ('11000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'Diagnostics & Imaging', 'DGI');

insert into public.practitioners (id, organization_id, department_id, display_name, specialty, is_bookable) values
  ('20000000-0000-4000-8000-000000001001', '10000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'Dr. Elena Marsh', 'General practitioner', true),
  ('20000000-0000-4000-8000-000000001002', '10000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000002', 'Dr. Samuel Adeyemi', 'Cardiologist', true),
  ('20000000-0000-4000-8000-000000001003', '10000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000003', 'Dr. Hana Kobayashi', 'Orthopaedic specialist', true),
  ('20000000-0000-4000-8000-000000001004', '10000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000004', 'Dr. Miguel Santos', 'Paediatrician', true),
  ('20000000-0000-4000-8000-000000001005', '10000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'Dr. Freya Lindqvist', 'General practitioner', true),
  ('20000000-0000-4000-8000-000000001006', '10000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000005', 'Dr. Arjun Patel', 'Radiologist', false);

insert into public.patients (id, organization_id, medical_record_number, full_name, dob, gender, phone, email, allergies, registration_status, primary_practitioner_id)
select ('30000000-0000-4000-8000-0000000' || v.num)::uuid, '10000000-0000-4000-8000-000000000001', 'PT-' || v.num, v.full_name, v.dob::date, v.gender,
       v.phone, v.email, v.allergies::text[], v.reg, ('20000000-0000-4000-8000-00000000' || v.pr)::uuid
from (values
  ('20481', 'Amara Okafor', '1992-04-11', 'F', '+00 555 0101', 'amara.okafor@example.org', '{Penicillin}', 'Complete', '1001'),
  ('20482', 'Lucas Bergström', '1968-08-02', 'M', '+00 555 0102', 'lucas.bergstrom@example.org', '{}', 'Complete', '1001'),
  ('20483', 'Mei Tanaka', '1999-01-23', 'F', '+00 555 0103', 'mei.tanaka@example.org', '{Latex}', 'Complete', '1001'),
  ('20484', 'Rafael Monteiro', '1981-06-30', 'M', '+00 555 0104', 'rafael.monteiro@example.org', '{}', 'Complete', '1001'),
  ('20485', 'Ingrid Halvorsen', '1955-11-14', 'F', '+00 555 0105', 'ingrid.halvorsen@example.org', '{Ibuprofen}', 'Complete', '1002'),
  ('20486', 'Kwame Mensah', '1987-03-05', 'M', '+00 555 0106', 'kwame.mensah@example.org', '{}', 'Complete', '1001'),
  ('20487', 'Sofia Marchetti', '2014-09-19', 'F', '+00 555 0107', 'marchetti.family@example.org', '{Peanuts}', 'Complete', '1004'),
  ('20488', 'Daniel Novak', '1963-02-27', 'M', '+00 555 0108', 'daniel.novak@example.org', '{}', 'Pending', '1002'),
  ('20489', 'Leila Haddad', '1977-07-08', 'F', '+00 555 0109', 'leila.haddad@example.org', '{}', 'Pending', '1001'),
  ('20490', 'Tomás Rivera', '1996-12-01', 'M', '+00 555 0110', 'tomas.rivera@example.org', '{}', 'Not started', '1003')
) as v (num, full_name, dob, gender, phone, email, allergies, reg, pr);

insert into public.appointments (organization_id, patient_id, practitioner_id, department_id, time_range, appointment_type, status, location, queue_token, wait_minutes)
select pr.organization_id, ('30000000-0000-4000-8000-0000000' || v.pt)::uuid, pr.id, pr.department_id,
       tstzrange(v.ts::timestamp at time zone 'Asia/Kolkata', (v.ts::timestamp + interval '30 minutes') at time zone 'Asia/Kolkata', '[)'),
       v.kind, v.status::public.appointment_status, v.location, v.token, v.wait
from (values
  ('20485', '1005', '2026-12-17 08:00', 'General consultation', 'cancelled', 'Room 3', null, null),
  ('20482', '1001', '2026-12-17 08:30', 'Blood pressure review', 'completed', 'Room 2', null, null),
  ('20487', '1004', '2026-12-17 08:45', 'Paediatric follow-up', 'completed', 'Room 6', null, null),
  ('20483', '1001', '2026-12-17 09:00', 'General consultation', 'completed', 'Room 2', null, null),
  ('20485', '1002', '2026-12-17 09:15', 'Cardiology review', 'waiting', 'Room 4', 'C-07', 26),
  ('20484', '1001', '2026-12-17 09:30', 'Diabetes follow-up', 'in_consultation', 'Room 2', 'G-11', 0),
  ('20488', '1002', '2026-12-17 09:45', 'Cardiology consultation', 'checked_in', 'Room 4', 'C-08', 9),
  ('20486', '1001', '2026-12-17 10:00', 'Back pain review', 'waiting', 'Room 2', 'G-12', 14),
  ('20490', '1003', '2026-12-17 10:15', 'Orthopaedic consultation', 'confirmed', 'Room 5', null, null),
  ('20481', '1001', '2026-12-17 10:30', 'Follow-up consultation', 'confirmed', 'Room 2', null, null),
  ('20489', '1001', '2026-12-17 11:00', 'New patient consultation', 'scheduled', 'Room 2', null, null),
  ('20488', '1006', '2026-12-17 11:30', 'Chest imaging', 'scheduled', 'Imaging suite A', null, null),
  ('20481', '1002', '2026-12-22 14:00', 'Cardiology review', 'scheduled', 'Room 4', null, null),
  ('20481', '1006', '2027-01-08 09:00', 'Echocardiogram', 'scheduled', 'Imaging suite B', null, null),
  ('20481', '1001', '2026-11-19 10:00', 'General consultation', 'completed', 'Room 2', null, null),
  ('20481', '1005', '2026-10-02 15:30', 'Asthma review', 'completed', 'Room 3', null, null),
  ('20481', '1003', '2026-09-10 11:00', 'Orthopaedic consultation', 'cancelled', 'Room 5', null, null)
) as v (pt, pr, ts, kind, status, location, token, wait)
join public.practitioners pr on pr.id = ('20000000-0000-4000-8000-00000000' || v.pr)::uuid;

insert into public.call_history (id, organization_id, caller_phone_masked, language, status, routing_mode, scenario, enquiry_category, outcome, handover_requested, handover_reason, handover_notes, duration_seconds, started_at, ended_at) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '+00 555 ••01', 'English', 'completed', 'hybrid', 'normal', 'hours', 'resolved_by_ai', false, null, null, 74, '2026-12-17 04:10:00+00', '2026-12-17 04:11:14+00'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '+00 555 ••07', 'Telugu', 'callback', 'hybrid', 'busy', 'callback', 'callback_scheduled', true, 'Caller asked for a staff member', 'Sample handover: wants to move a paediatric follow-up.', 132, '2026-12-17 05:02:00+00', '2026-12-17 05:04:12+00'),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '+00 555 ••09', 'Hindi', 'missed', 'hybrid', 'closed', 'general', 'missed', false, null, null, 0, '2026-12-16 14:30:00+00', '2026-12-16 14:30:25+00');

insert into public.callback_requests (organization_id, call_id, caller_name, caller_phone, language, preferred_time_window, reason, status) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'Giulia Marchetti (fictional)', '+00 555 0107', 'Telugu', 'Weekday mornings', 'Move a paediatric follow-up', 'pending'),
  ('10000000-0000-4000-8000-000000000001', null, 'Leila Haddad (fictional)', '+00 555 0109', 'Hindi', 'After 15:00', 'Question about registration forms', 'pending');