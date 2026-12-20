-- =====================================================================
-- Sevanya: registration verification and same-day check-in / queue tokens
-- Additive only. No existing row is rewritten.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Schema additions
-- ---------------------------------------------------------------------
alter table public.appointments add column if not exists queue_date date;
comment on column public.appointments.queue_date is
  'Clinic-local date on which check-in allocated queue_token. Null for records that predate check-in.';

alter table public.appointments
  add constraint appointment_queue_date_needs_token check (queue_date is null or queue_token is not null);

create unique index appointments_queue_token_per_day
  on public.appointments (organization_id, queue_date, queue_token)
  where queue_date is not null;

create table app_security.queue_token_counters (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  queue_date date not null,
  last_number integer not null check (last_number >= 1),
  primary key (organization_id, queue_date)
);
alter table app_security.queue_token_counters enable row level security;
revoke all on app_security.queue_token_counters from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Table guard: check-in must allocate a token; allocated tokens are immutable
-- ---------------------------------------------------------------------
create or replace function app_security.enforce_appointment_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.patient_id is distinct from old.patient_id then
    raise exception 'An appointment cannot be moved to another patient' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if not app_security.valid_appointment_transition(old.status, new.status) then
      raise exception 'Appointment cannot move from % to %', old.status, new.status using errcode = '22023';
    end if;
    if new.status = 'checked_in' and (new.queue_token is null or new.queue_date is null) then
      raise exception 'Check-in must allocate a queue token' using errcode = '22023';
    end if;
    if new.status in ('waiting', 'in_consultation') and new.queue_token is null then
      raise exception 'This visit has not been checked in' using errcode = '22023';
    end if;
  end if;
  if old.queue_date is not null
     and (new.queue_token is distinct from old.queue_token or new.queue_date is distinct from old.queue_date) then
    raise exception 'An allocated queue token cannot be changed' using errcode = '22023';
  end if;
  if old.queue_date is null and new.queue_date is not null
     and not (new.status = 'checked_in' and old.status in ('scheduled', 'confirmed')) then
    raise exception 'A queue token can only be allocated at check-in' using errcode = '22023';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Trusted operations (private; security definer; reached through invoker wrappers)
-- ---------------------------------------------------------------------
create function app_security.verify_patient_registration(p_org uuid, p_patient uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_patient public.patients;
begin
  if auth.uid() is null
     or not app_security.has_org_role(p_org, array['operations_staff', 'administrator']::public.app_role[])
     or not exists (select 1 from public.organizations o where o.id = p_org and o.is_fictional) then
    raise exception 'You are not allowed to verify registrations' using errcode = '42501';
  end if;

  select * into v_patient from public.patients p
  where p.id = p_patient and p.organization_id = p_org for update;
  if not found then
    raise exception 'Patient not found in this organisation' using errcode = 'P0002';
  end if;

  if v_patient.registration_status = 'Complete' then
    return 'Complete';
  end if;

  if length(btrim(coalesce(v_patient.medical_record_number, ''))) = 0
     or length(btrim(coalesce(v_patient.full_name, ''))) = 0
     or v_patient.dob is null or v_patient.dob > current_date
     or (length(btrim(coalesce(v_patient.phone, ''))) = 0 and length(btrim(coalesce(v_patient.email, ''))) = 0) then
    raise exception 'Registration details are incomplete' using errcode = '22023';
  end if;

  update public.patients p set registration_status = 'Complete' where p.id = p_patient and p.organization_id = p_org;
  perform app_security.log_audit(p_org, 'registration.verified', 'patient', p_patient::text,
    jsonb_build_object('from', v_patient.registration_status, 'to', 'Complete'));
  return 'Complete';
end $$;

create function app_security.check_in_appointment(p_org uuid, p_appointment uuid)
returns table (appointment_id uuid, queue_token text, status public.appointment_status)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_appt public.appointments;
  v_registration text;
  v_tz text;
  v_today date;
  v_day date;
  v_n integer;
  v_token text;
begin
  if auth.uid() is null
     or not app_security.has_org_role(p_org, array['operations_staff', 'administrator']::public.app_role[])
     or not exists (select 1 from public.organizations o where o.id = p_org and o.is_fictional) then
    raise exception 'You are not allowed to check patients in' using errcode = '42501';
  end if;

  select a.* into v_appt from public.appointments a
  where a.id = p_appointment and a.organization_id = p_org for update;
  if not found then
    raise exception 'Appointment not found in this organisation' using errcode = 'P0002';
  end if;

  select p.registration_status into v_registration from public.patients p
  where p.id = v_appt.patient_id and p.organization_id = p_org for update;

  select c.timezone into v_tz from public.clinic_settings c where c.organization_id = p_org;
  if not found then
    raise exception 'Clinic hours are not configured' using errcode = '22023';
  end if;
  v_today := (now() at time zone v_tz)::date;
  v_day := (v_appt.starts_at at time zone v_tz)::date;

  if v_day <> v_today then
    raise exception 'Check-in is only available on the day of the visit' using errcode = '22023';
  end if;

  -- Repeat request: hand back the token already issued, with no change and no audit entry.
  if v_appt.status in ('checked_in', 'waiting') and v_appt.queue_token is not null then
    return query select v_appt.id, v_appt.queue_token, v_appt.status;
    return;
  end if;

  if v_appt.status not in ('scheduled', 'confirmed') then
    raise exception 'A % visit cannot be checked in', v_appt.status using errcode = '22023';
  end if;
  if v_registration is distinct from 'Complete' then
    raise exception 'Registration must be verified before check-in' using errcode = '22023';
  end if;

  -- One allocator at a time per organisation and clinic day.
  perform pg_advisory_xact_lock(hashtextextended('sevanya.queue:' || p_org::text || ':' || v_today::text, 0));
  loop
    insert into app_security.queue_token_counters as c (organization_id, queue_date, last_number)
    values (p_org, v_today, 1)
    on conflict (organization_id, queue_date) do update set last_number = c.last_number + 1
    returning c.last_number into v_n;
    v_token := 'Q-' || lpad(v_n::text, 3, '0');
    if length(v_token) > 12 then
      raise exception 'No queue tokens are left for today' using errcode = '54000';
    end if;
    exit when not exists (
      select 1 from public.appointments a
      where a.organization_id = p_org and a.queue_token = v_token
        and (a.queue_date = v_today or (a.starts_at at time zone v_tz)::date = v_today)
    );
  end loop;

  update public.appointments a
  set queue_token = v_token, queue_date = v_today, status = 'checked_in'
  where a.id = p_appointment and a.organization_id = p_org;

  perform app_security.log_audit(p_org, 'appointment.checked_in', 'appointment', p_appointment::text,
    jsonb_build_object('from', v_appt.status, 'queue_token', v_token, 'queue_date', v_today));

  return query select v_appt.id, v_token, 'checked_in'::public.appointment_status;
end $$;

-- Existing status changes stay as they were; they just cannot stand in for check-in.
create or replace function app_security.transition_appointment(p_appointment uuid, p_status public.appointment_status)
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
  if p_status = 'checked_in' then
    raise exception 'Use check-in to check a patient in' using errcode = '22023';
  end if;
  if p_status in ('waiting', 'in_consultation') then
    if v_appt.queue_token is null then
      raise exception 'This visit has not been checked in' using errcode = '22023';
    end if;
    if v_appt.queue_date is not null and not exists (
      select 1 from public.patients p
      where p.id = v_appt.patient_id and p.organization_id = v_appt.organization_id and p.registration_status = 'Complete'
    ) then
      raise exception 'Registration must be verified before the visit continues' using errcode = '22023';
    end if;
  end if;
  update public.appointments set status = p_status where id = p_appointment;
  perform app_security.log_audit(v_appt.organization_id, 'appointment.status_changed', 'appointment', p_appointment::text,
    jsonb_build_object('from', v_appt.status, 'to', p_status));
  return p_status;
end $$;

revoke all on function
  app_security.verify_patient_registration(uuid, uuid),
  app_security.check_in_appointment(uuid, uuid)
from public, anon, authenticated;
grant execute on function
  app_security.verify_patient_registration(uuid, uuid),
  app_security.check_in_appointment(uuid, uuid)
to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Public entry points (run as the caller)
-- ---------------------------------------------------------------------
create function public.verify_patient_registration(p_organization_id uuid, p_patient_id uuid)
returns text language sql set search_path = '' as $$ select app_security.verify_patient_registration(p_organization_id, p_patient_id) $$;

create function public.check_in_appointment(p_organization_id uuid, p_appointment_id uuid)
returns table (appointment_id uuid, queue_token text, status public.appointment_status)
language sql set search_path = '' as $$ select * from app_security.check_in_appointment(p_organization_id, p_appointment_id) $$;

revoke all on function
  public.verify_patient_registration(uuid, uuid),
  public.check_in_appointment(uuid, uuid)
from public, anon;
grant execute on function
  public.verify_patient_registration(uuid, uuid),
  public.check_in_appointment(uuid, uuid)
to authenticated, service_role;

-- >>> integration checks
-- Runs on temporary organisations that are rolled back. Any failed check aborts the migration.
do $checks$
declare
  v_ids uuid[];
  v_ops uuid; v_doc uuid; v_pat uuid;
  v_b uuid := gen_random_uuid(); v_c uuid := gen_random_uuid(); v_d uuid := gen_random_uuid();
  v_dept uuid := gen_random_uuid(); v_pr uuid := gen_random_uuid();
  v_ddept uuid := gen_random_uuid(); v_dpr uuid := gen_random_uuid(); v_dp uuid := gen_random_uuid(); v_da uuid := gen_random_uuid();
  v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid(); v_p3 uuid := gen_random_uuid();
  v_a1 uuid := gen_random_uuid(); v_a2 uuid := gen_random_uuid(); v_a3 uuid := gen_random_uuid(); v_a4 uuid := gen_random_uuid();
  v_a5 uuid := gen_random_uuid(); v_a6 uuid := gen_random_uuid(); v_a7 uuid := gen_random_uuid(); v_a8 uuid := gen_random_uuid();
  v_a9 uuid := gen_random_uuid(); v_a10 uuid := gen_random_uuid(); v_a11 uuid := gen_random_uuid();
  v_tz text := 'Asia/Kolkata';
  v_today date; v_d0 timestamptz;
  v_cases text[]; v_case text[]; v_state text; v_txt text; v_n bigint;
  v_r record;
begin
  select array_agg(id order by id) into v_ids from (select id from public.profiles order by id limit 3) s;
  if coalesce(cardinality(v_ids), 0) < 3 then
    raise notice 'Check-in integration checks skipped: three existing accounts are needed';
    return;
  end if;
  v_ops := v_ids[1]; v_doc := v_ids[2]; v_pat := v_ids[3];
  v_today := (now() at time zone v_tz)::date;
  v_d0 := v_today::timestamp at time zone v_tz;

  begin
    -- Fixtures -----------------------------------------------------------
    insert into public.organizations (id, slug, name, is_fictional) values
      (v_b, 'zz-checkin-selftest-b', 'Selftest B (fictional)', true),
      (v_c, 'zz-checkin-selftest-c', 'Selftest C (fictional)', true),
      (v_d, 'zz-checkin-selftest-d', 'Selftest D', false);
    insert into public.clinic_settings (organization_id, clinic_name, timezone) values
      (v_b, 'Selftest B', v_tz), (v_d, 'Selftest D', v_tz);
    insert into public.organization_memberships (organization_id, profile_id, role, is_active) values
      (v_b, v_ops, 'operations_staff', true), (v_b, v_doc, 'doctor', true), (v_b, v_pat, 'patient', true),
      (v_d, v_ops, 'operations_staff', true);
    insert into public.departments (id, organization_id, name, code) values
      (v_dept, v_b, 'Selftest', 'ZZT'), (v_ddept, v_d, 'Selftest', 'ZZT');
    insert into public.practitioners (id, organization_id, department_id, profile_id, display_name, specialty) values
      (v_pr, v_b, v_dept, v_doc, 'Selftest Doctor', 'Selftest'), (v_dpr, v_d, v_ddept, null, 'Selftest Doctor', 'Selftest');
    insert into public.patients (id, organization_id, profile_id, medical_record_number, full_name, dob, phone, registration_status) values
      (v_p1, v_b, v_pat, 'ZZ-1', 'Selftest One', date '1990-01-01', '000', 'Complete'),
      (v_p2, v_b, null, 'ZZ-2', 'Selftest Two', date '1990-01-01', '000', 'Pending'),
      (v_p3, v_b, null, 'ZZ-3', 'Selftest Three', date '1990-01-01', null, 'Pending'),
      (v_dp, v_d, null, 'ZZ-1', 'Selftest Other', date '1990-01-01', '000', 'Complete');
    insert into public.appointments (id, organization_id, patient_id, practitioner_id, department_id, time_range, appointment_type, status, queue_token) values
      (v_a1,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '30 minutes',  v_d0 + interval '45 minutes'), 'Selftest', 'scheduled', null),
      (v_a2,  v_b, v_p2, v_pr, v_dept, tstzrange(v_d0 + interval '90 minutes',  v_d0 + interval '105 minutes'), 'Selftest', 'confirmed', null),
      (v_a3,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '1 day 30 minutes', v_d0 + interval '1 day 45 minutes'), 'Selftest', 'scheduled', null),
      (v_a4,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 - interval '60 minutes', v_d0 - interval '45 minutes'), 'Selftest', 'confirmed', null),
      (v_a5,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '180 minutes', v_d0 + interval '195 minutes'), 'Selftest', 'cancelled', null),
      (v_a6,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '240 minutes', v_d0 + interval '255 minutes'), 'Selftest', 'completed', null),
      (v_a7,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '300 minutes', v_d0 + interval '315 minutes'), 'Selftest', 'waiting', 'Q-002'),
      (v_a8,  v_b, v_p3, v_pr, v_dept, tstzrange(v_d0 + interval '360 minutes', v_d0 + interval '375 minutes'), 'Selftest', 'checked_in', 'C-08'),
      (v_a9,  v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '420 minutes', v_d0 + interval '435 minutes'), 'Selftest', 'scheduled', null),
      (v_a10, v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '480 minutes', v_d0 + interval '495 minutes'), 'Selftest', 'scheduled', null),
      (v_a11, v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '540 minutes', v_d0 + interval '555 minutes'), 'Selftest', 'scheduled', null),
      (v_da,  v_d, v_dp, v_dpr, v_ddept, tstzrange(v_d0 + interval '30 minutes', v_d0 + interval '45 minutes'), 'Selftest', 'scheduled', null);

    -- Phase 1: everything here must be refused ----------------------------
    v_cases := array[
      array['verify as doctor', v_doc::text, format('select app_security.verify_patient_registration(%L, %L)', v_b, v_p2), '42501'],
      array['verify as patient', v_pat::text, format('select app_security.verify_patient_registration(%L, %L)', v_b, v_p2), '42501'],
      array['verify signed out', '', format('select app_security.verify_patient_registration(%L, %L)', v_b, v_p2), '42501'],
      array['verify in organisation without membership', v_ops::text, format('select app_security.verify_patient_registration(%L, %L)', v_c, v_p2), '42501'],
      array['verify in non-fictional organisation', v_ops::text, format('select app_security.verify_patient_registration(%L, %L)', v_d, v_dp), '42501'],
      array['verify patient of another organisation', v_ops::text, format('select app_security.verify_patient_registration(%L, %L)', v_b, v_dp), 'P0002'],
      array['verify with missing contact details', v_ops::text, format('select app_security.verify_patient_registration(%L, %L)', v_b, v_p3), '22023'],
      array['check-in as doctor', v_doc::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a1), '42501'],
      array['check-in as patient', v_pat::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a1), '42501'],
      array['check-in signed out', '', format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a1), '42501'],
      array['check-in in organisation without membership', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_c, v_a1), '42501'],
      array['check-in in non-fictional organisation', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_d, v_da), '42501'],
      array['check-in appointment of another organisation', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_da), 'P0002'],
      array['check-in with unverified registration', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a2), '22023'],
      array['check-in future visit', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a3), '22023'],
      array['check-in historical visit', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a4), '22023'],
      array['check-in cancelled visit', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a5), '22023'],
      array['check-in completed visit', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a6), '22023'],
      array['status change straight to checked_in', v_ops::text, format('select app_security.transition_appointment(%L, %L)', v_a11, 'checked_in'), '22023'],
      array['table update to checked_in without token', v_ops::text, format('update public.appointments set status = %L where id = %L', 'checked_in', v_a11), '22023'],
      array['status change to waiting without check-in', v_ops::text, format('select app_security.transition_appointment(%L, %L)', v_a11, 'waiting'), '22023']
    ];
    foreach v_case slice 1 in array v_cases loop
      perform set_config('request.jwt.claims', case when v_case[2] = '' then '' else json_build_object('sub', v_case[2])::text end, true);
      begin execute v_case[3]; v_state := '00000';
      exception when others then get stacked diagnostics v_state = returned_sqlstate; end;
      if v_state <> v_case[4] then
        raise exception 'CHECK FAILED (%): expected % got %', v_case[1], v_case[4], v_state using errcode = 'ZZ001';
      end if;
    end loop;
    select (select count(*) from public.appointments a where a.organization_id in (v_b, v_d) and a.queue_date is not null)
         + (select count(*) from app_security.queue_token_counters q where q.organization_id in (v_b, v_c, v_d))
         + (select count(*) from public.audit_logs l where l.organization_id in (v_b, v_c, v_d)) into v_n;
    if v_n <> 0 then raise exception 'CHECK FAILED: refused requests left changes behind (%)', v_n using errcode = 'ZZ001'; end if;

    -- Phase 2: permitted paths --------------------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', v_ops)::text, true);

    select * into v_r from app_security.check_in_appointment(v_b, v_a1);
    if v_r.queue_token <> 'Q-001' or v_r.status <> 'checked_in' or v_r.appointment_id <> v_a1 then
      raise exception 'CHECK FAILED: first check-in returned % %', v_r.queue_token, v_r.status using errcode = 'ZZ001'; end if;
    if not exists (select 1 from public.appointments a where a.id = v_a1 and a.status = 'checked_in' and a.queue_token = 'Q-001' and a.queue_date = v_today) then
      raise exception 'CHECK FAILED: check-in did not store token and status together' using errcode = 'ZZ001'; end if;
    if not exists (select 1 from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted) then
      raise exception 'CHECK FAILED: allocation lock not held' using errcode = 'ZZ001'; end if;
    select * into v_r from app_security.check_in_appointment(v_b, v_a1);
    select count(*) into v_n from public.audit_logs l where l.organization_id = v_b and l.action = 'appointment.checked_in' and l.resource_id = v_a1::text;
    if v_r.queue_token <> 'Q-001' or v_r.status <> 'checked_in' or v_n <> 1
       or (select q.last_number from app_security.queue_token_counters q where q.organization_id = v_b and q.queue_date = v_today) <> 1 then
      raise exception 'CHECK FAILED: repeated check-in was not idempotent' using errcode = 'ZZ001'; end if;

    v_txt := app_security.verify_patient_registration(v_b, v_p2);
    v_txt := v_txt || '/' || app_security.verify_patient_registration(v_b, v_p2);
    select count(*) into v_n from public.audit_logs l where l.organization_id = v_b and l.action = 'registration.verified' and l.resource_id = v_p2::text;
    if v_txt <> 'Complete/Complete' or v_n <> 1
       or not exists (select 1 from public.patients p where p.id = v_p2 and p.registration_status = 'Complete') then
      raise exception 'CHECK FAILED: registration verification (% / % audit rows)', v_txt, v_n using errcode = 'ZZ001'; end if;

    select * into v_r from app_security.check_in_appointment(v_b, v_a2);
    if v_r.queue_token <> 'Q-003' then
      raise exception 'CHECK FAILED: allocator did not skip a token already in use (got %)', v_r.queue_token using errcode = 'ZZ001'; end if;
    perform app_security.transition_appointment(v_a2, 'waiting');
    select * into v_r from app_security.check_in_appointment(v_b, v_a2);
    select count(*) into v_n from public.audit_logs l where l.organization_id = v_b and l.action = 'appointment.checked_in' and l.resource_id = v_a2::text;
    if v_r.queue_token <> 'Q-003' or v_r.status <> 'waiting' or v_n <> 1 then
      raise exception 'CHECK FAILED: repeat on a waiting visit' using errcode = 'ZZ001'; end if;

    select * into v_r from app_security.check_in_appointment(v_b, v_a10);
    if v_r.queue_token <> 'Q-004' then raise exception 'CHECK FAILED: expected Q-004 got %', v_r.queue_token using errcode = 'ZZ001'; end if;
    perform app_security.transition_appointment(v_a10, 'cancelled');
    perform app_security.transition_appointment(v_a8, 'waiting');          -- earlier-style checked_in record, unverified patient

    perform set_config('request.jwt.claims', json_build_object('sub', v_pat)::text, true);
    perform app_security.transition_appointment(v_a9, 'confirmed');        -- patient confirms
    perform app_security.transition_appointment(v_a11, 'cancelled');       -- patient cancels

    perform set_config('request.jwt.claims', json_build_object('sub', v_ops)::text, true);
    select * into v_r from app_security.check_in_appointment(v_b, v_a9);
    if v_r.queue_token <> 'Q-005' then
      raise exception 'CHECK FAILED: token reused after cancellation (got %)', v_r.queue_token using errcode = 'ZZ001'; end if;

    perform set_config('request.jwt.claims', json_build_object('sub', v_doc)::text, true);
    perform app_security.transition_appointment(v_a1, 'in_consultation');  -- doctor, own visit, new check-in
    perform app_security.transition_appointment(v_a1, 'completed');
    perform app_security.transition_appointment(v_a7, 'in_consultation');  -- doctor, earlier-style waiting record

    update public.patients set registration_status = 'Pending' where id = v_p1;

    -- Phase 3: refused after state exists ---------------------------------
    v_cases := array[
      array['check-in cancelled visit that held a token', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a10), '22023'],
      array['check-in completed visit that held a token', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a1), '22023'],
      array['new check-in continues with unverified registration', v_ops::text, format('select app_security.transition_appointment(%L, %L)', v_a9, 'waiting'), '22023'],
      array['change an allocated token', v_ops::text, format('update public.appointments set queue_token = %L where id = %L', 'Q-900', v_a9), '22023'],
      array['duplicate token on the same day', v_ops::text, format(
        'insert into public.appointments (organization_id, patient_id, practitioner_id, department_id, time_range, appointment_type, status, queue_token, queue_date) values (%L, %L, %L, %L, tstzrange(%L::timestamptz, %L::timestamptz), %L, %L, %L, %L)',
        v_b, v_p2, v_pr, v_dept, v_d0 + interval '660 minutes', v_d0 + interval '675 minutes', 'Selftest', 'checked_in', 'Q-001', v_today), '23505'],
      array['doctor checks in', v_doc::text, format('select app_security.transition_appointment(%L, %L)', v_a9, 'checked_in'), '42501']
    ];
    foreach v_case slice 1 in array v_cases loop
      perform set_config('request.jwt.claims', case when v_case[2] = '' then '' else json_build_object('sub', v_case[2])::text end, true);
      begin execute v_case[3]; v_state := '00000';
      exception when others then get stacked diagnostics v_state = returned_sqlstate; end;
      if v_state <> v_case[4] then
        raise exception 'CHECK FAILED (%): expected % got %', v_case[1], v_case[4], v_state using errcode = 'ZZ001';
      end if;
    end loop;

    select count(*) - count(distinct a.queue_token) into v_n from public.appointments a
    where a.organization_id = v_b and a.queue_token is not null;
    if v_n <> 0 then raise exception 'CHECK FAILED: duplicate queue tokens' using errcode = 'ZZ001'; end if;
    select count(*) into v_n from public.audit_logs l where l.organization_id = v_b and l.action = 'appointment.checked_in';
    if v_n <> 4 then raise exception 'CHECK FAILED: expected 4 check-in audit entries, found %', v_n using errcode = 'ZZ001'; end if;

    raise exception 'rollback fixtures' using errcode = 'ZZ999';
  exception when sqlstate 'ZZ999' then null;
  end;

  -- Privileges ------------------------------------------------------------
  if has_function_privilege('anon', 'public.verify_patient_registration(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.check_in_appointment(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'app_security.verify_patient_registration(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'app_security.check_in_appointment(uuid, uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.verify_patient_registration(uuid, uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.check_in_appointment(uuid, uuid)', 'execute')
     or has_table_privilege('authenticated', 'app_security.queue_token_counters', 'select')
     or has_table_privilege('anon', 'app_security.queue_token_counters', 'select')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname in ('verify_patient_registration', 'check_in_appointment') and p.prosecdef) then
    raise exception 'CHECK FAILED: function or table privileges are wider than intended' using errcode = 'ZZ001';
  end if;
  if exists (select 1 from public.organizations o where o.slug like 'zz-checkin-selftest-%') then
    raise exception 'CHECK FAILED: fixtures were not rolled back' using errcode = 'ZZ001';
  end if;
end $checks$;
-- <<< integration checks