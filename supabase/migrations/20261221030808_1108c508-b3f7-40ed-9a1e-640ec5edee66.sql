-- =====================================================================
-- Patient phone: required + validated for new registrations, staff phone update,
-- clearer verification error, queue token formatting for >= 1000.
-- Additive: no table, policy or existing-row changes.
-- =====================================================================

-- Canonical international phone: '+' then 7-15 digits, first digit non-zero.
create function app_security.normalize_phone(p_phone text)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := btrim(coalesce(p_phone, ''), E' \t\n\r');
begin
  if v = '' then
    raise exception 'A phone number is required' using errcode = '22023';
  end if;
  if v !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'Phone number must be in international format: + followed by 7 to 15 digits, for example +919876543210' using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function app_security.normalize_phone(text) from public, anon, authenticated;

-- Same arguments, return type and grants as before; phone is now required and canonical.
create or replace function app_security.register_patient(p_org uuid, p_mrn text, p_full_name text, p_dob date, p_gender text, p_phone text, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_phone text;
begin
  if auth.uid() is null
     or not app_security.has_org_role(p_org, array['operations_staff', 'administrator']::public.app_role[])
     or not exists (select 1 from public.organizations o where o.id = p_org and o.is_fictional) then
    raise exception 'You are not allowed to register patients' using errcode = '42501';
  end if;
  v_phone := app_security.normalize_phone(p_phone);
  insert into public.patients (organization_id, medical_record_number, full_name, dob, gender, phone, email)
  values (p_org, btrim(p_mrn), btrim(p_full_name), p_dob, nullif(btrim(p_gender), ''), v_phone, nullif(lower(btrim(p_email)), ''))
  returning id into v_id;
  perform app_security.log_audit(p_org, 'patient.registered', 'patient', v_id::text, '{}'::jsonb);
  return v_id;
end $$;

create function app_security.update_patient_phone(p_org uuid, p_patient uuid, p_phone text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_old text; v_phone text;
begin
  if auth.uid() is null
     or not app_security.has_org_role(p_org, array['operations_staff', 'administrator']::public.app_role[])
     or not exists (select 1 from public.organizations o where o.id = p_org and o.is_fictional) then
    raise exception 'You are not allowed to update patient contact details' using errcode = '42501';
  end if;

  select p.phone into v_old from public.patients p
  where p.id = p_patient and p.organization_id = p_org for update;
  if not found then
    raise exception 'Patient not found in this organisation' using errcode = 'P0002';
  end if;

  v_phone := app_security.normalize_phone(p_phone);
  if v_old is not distinct from v_phone then
    return v_phone;
  end if;

  update public.patients p set phone = v_phone where p.id = p_patient and p.organization_id = p_org;
  perform app_security.log_audit(p_org, 'patient.phone_updated', 'patient', p_patient::text,
    jsonb_build_object('had_previous_phone', length(btrim(coalesce(v_old, ''))) > 0));
  return v_phone;
end $$;

revoke all on function app_security.update_patient_phone(uuid, uuid, text) from public, anon, authenticated;
grant execute on function app_security.update_patient_phone(uuid, uuid, text) to authenticated, service_role;

create function public.update_patient_phone(p_organization_id uuid, p_patient_id uuid, p_phone text)
returns text language sql set search_path = '' as $$ select app_security.update_patient_phone(p_organization_id, p_patient_id, p_phone) $$;

revoke all on function public.update_patient_phone(uuid, uuid, text) from public, anon;
grant execute on function public.update_patient_phone(uuid, uuid, text) to authenticated, service_role;

-- Same contract; only the missing-contact case gets its own message.
create or replace function app_security.verify_patient_registration(p_org uuid, p_patient uuid)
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
     or v_patient.dob is null or v_patient.dob > current_date then
    raise exception 'Registration details are incomplete' using errcode = '22023';
  end if;
  if length(btrim(coalesce(v_patient.phone, ''))) = 0 and length(btrim(coalesce(v_patient.email, ''))) = 0 then
    raise exception 'No contact details are saved for this patient. Add a phone number, then verify the registration.' using errcode = '22023';
  end if;

  update public.patients p set registration_status = 'Complete' where p.id = p_patient and p.organization_id = p_org;
  perform app_security.log_audit(p_org, 'registration.verified', 'patient', p_patient::text,
    jsonb_build_object('from', v_patient.registration_status, 'to', 'Complete'));
  return 'Complete';
end $$;

-- Identical to the previous version except for the token padding (no truncation from 1000 upward).
create or replace function app_security.check_in_appointment(p_org uuid, p_appointment uuid)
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
    v_token := 'Q-' || lpad(v_n::text, greatest(3, length(v_n::text)), '0');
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

-- =====================================================================
-- Self-checks on temporary fixtures (rolled back). The migration fails if any check fails.
-- =====================================================================
do $checks$
declare
  v_ids uuid[]; v_ops uuid; v_doc uuid; v_pat uuid;
  v_b uuid := gen_random_uuid(); v_c uuid := gen_random_uuid(); v_d uuid := gen_random_uuid();
  v_dept uuid := gen_random_uuid(); v_pr uuid := gen_random_uuid();
  v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid(); v_dp uuid := gen_random_uuid();
  v_a1 uuid := gen_random_uuid(); v_a2 uuid := gen_random_uuid();
  v_new uuid;
  v_tz text := 'Asia/Kolkata';
  v_today date; v_d0 timestamptz;
  v_cases text[]; v_case text[]; v_state text; v_txt text; v_t1 text; v_t2 text; v_n bigint;
  v_row public.patients;
begin
  select array_agg(id order by id) into v_ids from (select id from public.profiles order by id limit 3) s;
  if coalesce(cardinality(v_ids), 0) < 3 then
    raise notice 'Phone integration checks skipped: three existing accounts are needed';
    return;
  end if;
  v_ops := v_ids[1]; v_doc := v_ids[2]; v_pat := v_ids[3];
  v_today := (now() at time zone v_tz)::date;
  v_d0 := v_today::timestamp at time zone v_tz;

  begin
    insert into public.organizations (id, slug, name, is_fictional) values
      (v_b, 'zz-phone-selftest-b', 'Selftest B (fictional)', true),
      (v_c, 'zz-phone-selftest-c', 'Selftest C (fictional)', true),
      (v_d, 'zz-phone-selftest-d', 'Selftest D', false);
    insert into public.clinic_settings (organization_id, clinic_name, timezone) values (v_b, 'Selftest B', v_tz);
    insert into public.organization_memberships (organization_id, profile_id, role, is_active) values
      (v_b, v_ops, 'operations_staff', true), (v_b, v_doc, 'doctor', true), (v_b, v_pat, 'patient', true),
      (v_d, v_ops, 'operations_staff', true);
    insert into public.departments (id, organization_id, name, code) values (v_dept, v_b, 'Selftest', 'ZZT');
    insert into public.practitioners (id, organization_id, department_id, profile_id, display_name, specialty) values
      (v_pr, v_b, v_dept, v_doc, 'Selftest Doctor', 'Selftest');
    insert into public.patients (id, organization_id, profile_id, medical_record_number, full_name, dob, phone, email, registration_status) values
      (v_p1, v_b, v_pat, 'ZZ-1', 'Selftest Legacy No Contact', date '1990-01-01', null, null, 'Pending'),
      (v_p2, v_b, null,  'ZZ-2', 'Selftest Legacy Email Only', date '1990-01-01', null, 'legacy@selftest.invalid', 'Pending'),
      (v_dp, v_d, null,  'ZZ-1', 'Selftest Other', date '1990-01-01', null, null, 'Pending');
    insert into public.appointments (id, organization_id, patient_id, practitioner_id, department_id, time_range, appointment_type, status, queue_token) values
      (v_a1, v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '30 minutes', v_d0 + interval '45 minutes'), 'Selftest', 'scheduled', null),
      (v_a2, v_b, v_p1, v_pr, v_dept, tstzrange(v_d0 + interval '90 minutes', v_d0 + interval '105 minutes'), 'Selftest', 'confirmed', null);

    -- Phase 1: everything here must be refused ----------------------------
    v_cases := array[
      array['register without phone', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, null, null)', v_b, 'ZZ-10', 'X', '1990-01-01'), '22023'],
      array['register with blank phone', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '   '), '22023'],
      array['register with local number', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '9876543210'), '22023'],
      array['register with leading zero', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+0123456789'), '22023'],
      array['register with too few digits', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+123456'), '22023'],
      array['register with too many digits', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+1234567890123456'), '22023'],
      array['register with inner spaces', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+91 98765 43210'), '22023'],
      array['register as doctor', v_doc::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+919876543210'), '42501'],
      array['register as patient', v_pat::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+919876543210'), '42501'],
      array['register signed out', '', format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_b, 'ZZ-10', 'X', '1990-01-01', '+919876543210'), '42501'],
      array['register in organisation without membership', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_c, 'ZZ-10', 'X', '1990-01-01', '+919876543210'), '42501'],
      array['register in non-fictional organisation', v_ops::text, format('select app_security.register_patient(%L, %L, %L, date %L, null, %L, null)', v_d, 'ZZ-10', 'X', '1990-01-01', '+919876543210'), '42501'],
      array['update phone as doctor', v_doc::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_b, v_p1, '+919876543210'), '42501'],
      array['update phone as patient (own record)', v_pat::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_b, v_p1, '+919876543210'), '42501'],
      array['update phone signed out', '', format('select app_security.update_patient_phone(%L, %L, %L)', v_b, v_p1, '+919876543210'), '42501'],
      array['update phone in organisation without membership', v_ops::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_c, v_p1, '+919876543210'), '42501'],
      array['update phone in non-fictional organisation', v_ops::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_d, v_dp, '+919876543210'), '42501'],
      array['update phone of another organisation''s patient', v_ops::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_b, v_dp, '+919876543210'), 'P0002'],
      array['update phone of unknown patient', v_ops::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_b, gen_random_uuid(), '+919876543210'), 'P0002'],
      array['update with malformed phone', v_ops::text, format('select app_security.update_patient_phone(%L, %L, %L)', v_b, v_p1, '98765-43210'), '22023'],
      array['update with missing phone', v_ops::text, format('select app_security.update_patient_phone(%L, %L, null)', v_b, v_p1), '22023'],
      array['verify legacy record with no contact', v_ops::text, format('select app_security.verify_patient_registration(%L, %L)', v_b, v_p1), '22023'],
      array['check-in before verification', v_ops::text, format('select * from app_security.check_in_appointment(%L, %L)', v_b, v_a1), '22023']
    ];
    foreach v_case slice 1 in array v_cases loop
      perform set_config('request.jwt.claims', case when v_case[2] = '' then '' else json_build_object('sub', v_case[2])::text end, true);
      begin execute v_case[3]; v_state := '00000';
      exception when others then get stacked diagnostics v_state = returned_sqlstate; end;
      if v_state <> v_case[4] then
        raise exception 'CHECK FAILED (%): expected % got %', v_case[1], v_case[4], v_state using errcode = 'ZZ001';
      end if;
    end loop;
    if (select count(*) from public.patients p where p.organization_id in (v_b, v_c, v_d)) <> 3
       or (select count(*) from public.patients p where p.organization_id in (v_b, v_d) and p.phone is not null) <> 0
       or (select count(*) from public.audit_logs l where l.organization_id in (v_b, v_c, v_d)) <> 0 then
      raise exception 'CHECK FAILED: refused requests left changes behind' using errcode = 'ZZ001';
    end if;

    -- Phase 2: authorised staff ------------------------------------------
    perform set_config('request.jwt.claims', json_build_object('sub', v_ops)::text, true);

    begin perform app_security.verify_patient_registration(v_b, v_p1); v_txt := '';
    exception when sqlstate '22023' then get stacked diagnostics v_txt = message_text; end;
    if v_txt not ilike '%add a phone number%' then
      raise exception 'CHECK FAILED: missing-contact message is not distinct (%)', v_txt using errcode = 'ZZ001';
    end if;

    -- New registration: phone trimmed and stored canonically, email optional, no portal account needed.
    v_new := app_security.register_patient(v_b, 'ZZ-11', 'Selftest New', date '1991-02-03', null, '  +919876543210 ', null);
    select * into v_row from public.patients p where p.id = v_new;
    if v_row.phone <> '+919876543210' or v_row.email is not null or v_row.profile_id is not null or v_row.registration_status = 'Complete' then
      raise exception 'CHECK FAILED: new registration not stored as expected' using errcode = 'ZZ001';
    end if;
    if exists (select 1 from public.audit_logs l where l.organization_id = v_b and l.metadata::text like '%9876543210%') then
      raise exception 'CHECK FAILED: registration audit contains a phone number' using errcode = 'ZZ001';
    end if;

    -- Legacy email-only record still verifies without a phone.
    if app_security.verify_patient_registration(v_b, v_p2) <> 'Complete'
       or (select p.phone from public.patients p where p.id = v_p2) is not null then
      raise exception 'CHECK FAILED: legacy email-only record should verify without a phone' using errcode = 'ZZ001';
    end if;

    -- Legacy no-contact record: add phone (idempotent), then verify.
    v_t1 := app_security.update_patient_phone(v_b, v_p1, ' +919812345678 ');
    v_t2 := app_security.update_patient_phone(v_b, v_p1, '+919812345678');
    select * into v_row from public.patients p where p.id = v_p1;
    if v_t1 <> '+919812345678' or v_t2 <> v_t1 or v_row.phone <> v_t1
       or v_row.profile_id is distinct from v_pat or v_row.registration_status <> 'Pending' or v_row.email is not null
       or v_row.full_name <> 'Selftest Legacy No Contact' then
      raise exception 'CHECK FAILED: phone update changed more than the phone' using errcode = 'ZZ001';
    end if;
    select count(*) into v_n from public.audit_logs l where l.organization_id = v_b and l.action = 'patient.phone_updated' and l.resource_id = v_p1::text;
    if v_n <> 1 then raise exception 'CHECK FAILED: expected 1 phone audit entry, found %', v_n using errcode = 'ZZ001'; end if;
    if exists (select 1 from public.audit_logs l where l.organization_id = v_b and (l.metadata::text like '%9812345678%' or l.metadata::text like '%+91%')) then
      raise exception 'CHECK FAILED: audit contains a phone number' using errcode = 'ZZ001';
    end if;
    v_t1 := app_security.verify_patient_registration(v_b, v_p1);
    v_t2 := app_security.verify_patient_registration(v_b, v_p1);
    select count(*) into v_n from public.audit_logs l where l.organization_id = v_b and l.action = 'registration.verified' and l.resource_id = v_p1::text;
    if v_t1 <> 'Complete' or v_t2 <> 'Complete' or v_n <> 1 then
      raise exception 'CHECK FAILED: verification after phone update' using errcode = 'ZZ001';
    end if;
    -- Changing the phone of a Complete record keeps it Complete and leaves appointments alone.
    perform app_security.update_patient_phone(v_b, v_p1, '+447700900123');
    if (select p.registration_status from public.patients p where p.id = v_p1) <> 'Complete'
       or (select count(*) from public.appointments a where a.patient_id = v_p1 and a.status in ('scheduled', 'confirmed') and a.queue_token is null) <> 2 then
      raise exception 'CHECK FAILED: phone change affected status or appointments' using errcode = 'ZZ001';
    end if;

    -- Token formatting across 999 -> 1000.
    insert into app_security.queue_token_counters (organization_id, queue_date, last_number) values (v_b, v_today, 998);
    select queue_token into v_t1 from app_security.check_in_appointment(v_b, v_a1);
    select queue_token into v_t2 from app_security.check_in_appointment(v_b, v_a2);
    if v_t1 <> 'Q-999' or v_t2 <> 'Q-1000' then
      raise exception 'CHECK FAILED: token formatting, got % and %', v_t1, v_t2 using errcode = 'ZZ001';
    end if;
    select queue_token into v_txt from app_security.check_in_appointment(v_b, v_a2);
    if v_txt <> 'Q-1000' then raise exception 'CHECK FAILED: repeat check-in token %', v_txt using errcode = 'ZZ001'; end if;

    raise exception 'rollback fixtures' using errcode = 'ZZ999';
  exception when sqlstate 'ZZ999' then null;
  end;

  -- Pure validation boundaries.
  if app_security.normalize_phone('+1234567') <> '+1234567' or app_security.normalize_phone(E'\t+123456789012345\n') <> '+123456789012345' then
    raise exception 'CHECK FAILED: phone boundaries' using errcode = 'ZZ001';
  end if;

  -- Privileges ------------------------------------------------------------
  if has_function_privilege('anon', 'public.update_patient_phone(uuid, uuid, text)', 'execute')
     or has_function_privilege('anon', 'app_security.update_patient_phone(uuid, uuid, text)', 'execute')
     or has_function_privilege('anon', 'public.register_patient(uuid, text, text, date, text, text, text)', 'execute')
     or has_function_privilege('anon', 'app_security.register_patient(uuid, text, text, date, text, text, text)', 'execute')
     or has_function_privilege('anon', 'app_security.normalize_phone(text)', 'execute')
     or has_function_privilege('authenticated', 'app_security.normalize_phone(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.update_patient_phone(uuid, uuid, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.register_patient(uuid, text, text, date, text, text, text)', 'execute')
     or has_table_privilege('authenticated', 'public.patients', 'insert')
     or has_table_privilege('anon', 'public.patients', 'select')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname in ('update_patient_phone', 'register_patient') and p.prosecdef)
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'app_security' and p.proname in ('update_patient_phone', 'register_patient', 'verify_patient_registration', 'check_in_appointment')
                  and (not p.prosecdef or p.proconfig is distinct from array['search_path=""'])) then
    raise exception 'CHECK FAILED: function or table privileges are not as intended' using errcode = 'ZZ001';
  end if;
  if exists (select 1 from public.organizations o where o.slug like 'zz-phone-selftest-%') then
    raise exception 'CHECK FAILED: fixtures were not rolled back' using errcode = 'ZZ001';
  end if;
end $checks$;