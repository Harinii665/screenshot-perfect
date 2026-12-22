-- =====================================================================
-- Clinical documentation: private notes + patient-safe published projection
-- Additive only. No existing rows, policies or grants are changed.
-- =====================================================================

-- Lets a note be tied to the visit's real patient and practitioner by foreign key.
alter table public.appointments
  add constraint appointments_note_identity_key unique (organization_id, id, patient_id, practitioner_id);

create table public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  appointment_id uuid not null,
  patient_id uuid not null,
  practitioner_id uuid not null,
  clinician_note text not null,
  patient_summary text not null default '',
  follow_up text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  constraint clinical_notes_appointment_key unique (appointment_id),
  constraint clinical_notes_projection_key unique (organization_id, appointment_id, patient_id),
  constraint clinical_notes_visit_fkey foreign key (organization_id, appointment_id, patient_id, practitioner_id)
    references public.appointments (organization_id, id, patient_id, practitioner_id) on delete cascade,
  constraint clinical_notes_patient_fkey foreign key (organization_id, patient_id)
    references public.patients (organization_id, id),
  constraint clinical_notes_practitioner_fkey foreign key (organization_id, practitioner_id)
    references public.practitioners (organization_id, id),
  constraint clinical_notes_clinician_note_check check (length(btrim(clinician_note)) >= 1 and length(clinician_note) <= 10000),
  constraint clinical_notes_patient_summary_check check (length(patient_summary) <= 3000),
  constraint clinical_notes_follow_up_check check (length(follow_up) <= 2000),
  constraint clinical_notes_published_needs_summary check (published_at is null or length(btrim(patient_summary)) >= 1)
);
create index clinical_notes_org_patient_idx on public.clinical_notes (organization_id, patient_id);
create index clinical_notes_org_practitioner_idx on public.clinical_notes (organization_id, practitioner_id);

revoke all on table public.clinical_notes from public, anon, authenticated, service_role;
alter table public.clinical_notes enable row level security;
-- No policies on purpose: every direct read or write is denied. Access is through the RPCs below.

create table public.published_visit_summaries (
  appointment_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  patient_id uuid not null,
  summary text not null,
  follow_up text not null default '',
  published_at timestamptz not null,
  constraint published_visit_summaries_note_fkey foreign key (organization_id, appointment_id, patient_id)
    references public.clinical_notes (organization_id, appointment_id, patient_id),
  constraint published_visit_summaries_patient_fkey foreign key (organization_id, patient_id)
    references public.patients (organization_id, id),
  constraint published_visit_summaries_summary_check check (length(btrim(summary)) >= 1 and length(summary) <= 3000),
  constraint published_visit_summaries_follow_up_check check (length(follow_up) <= 2000)
);
create index published_visit_summaries_patient_idx
  on public.published_visit_summaries (organization_id, patient_id, published_at desc);

revoke all on table public.published_visit_summaries from public, anon, authenticated, service_role;
alter table public.published_visit_summaries enable row level security;
-- No policies on purpose (deny-all). Patients read through list_published_visit_summaries.

-- ---------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------
create function app_security.guard_clinical_note()
returns trigger language plpgsql set search_path = '' as $$
declare v_now timestamptz := date_trunc('milliseconds', clock_timestamp());
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null then
      raise exception 'A published clinical note cannot be removed' using errcode = '55006';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.published_at is not null then
      raise exception 'A clinical note must be created as a draft' using errcode = '55006';
    end if;
    new.created_at := v_now;
    new.updated_at := v_now;
    return new;
  end if;
  if old.published_at is not null then
    raise exception 'A published clinical note cannot be changed' using errcode = '55006';
  end if;
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
     or new.appointment_id is distinct from old.appointment_id or new.patient_id is distinct from old.patient_id
     or new.practitioner_id is distinct from old.practitioner_id then
    raise exception 'A clinical note cannot be moved to another visit' using errcode = '55006';
  end if;
  new.created_at := old.created_at;
  -- Revision token: always strictly later than the previous one, millisecond precision.
  new.updated_at := greatest(v_now, old.updated_at + interval '1 millisecond');
  if new.published_at is not null then
    new.published_at := new.updated_at;
  end if;
  return new;
end $$;
revoke all on function app_security.guard_clinical_note() from public, anon, authenticated;

create trigger clinical_notes_guard before insert or update or delete on public.clinical_notes
  for each row execute function app_security.guard_clinical_note();

create function app_security.protect_published_summary()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'A published visit summary cannot be changed or removed' using errcode = '55006';
end $$;
revoke all on function app_security.protect_published_summary() from public, anon, authenticated;

create trigger published_visit_summaries_immutable before update or delete on public.published_visit_summaries
  for each row execute function app_security.protect_published_summary();

-- ---------------------------------------------------------------------
-- Private authorisation helper: signed-in active doctor of a fictional
-- organisation, owning an active practitioner record assigned to the visit.
-- ---------------------------------------------------------------------
create function app_security.clinical_note_visit(p_org uuid, p_appointment uuid, p_lock boolean)
returns public.appointments language plpgsql security definer set search_path = '' as $$
declare v_appt public.appointments;
begin
  if auth.uid() is null or p_org is null or p_appointment is null
     or not app_security.has_org_role(p_org, array['doctor']::public.app_role[])
     or not exists (select 1 from public.organizations o where o.id = p_org and o.is_fictional)
     or not exists (select 1 from public.practitioners pr
                    where pr.organization_id = p_org and pr.profile_id = auth.uid() and pr.is_active) then
    raise exception 'You are not allowed to access clinical notes' using errcode = '42501';
  end if;

  if p_lock then
    select a.* into v_appt from public.appointments a
    where a.id = p_appointment and a.organization_id = p_org
      and a.practitioner_id in (select pr.id from public.practitioners pr
                                where pr.organization_id = p_org and pr.profile_id = auth.uid() and pr.is_active)
    for update of a;
  else
    select a.* into v_appt from public.appointments a
    where a.id = p_appointment and a.organization_id = p_org
      and a.practitioner_id in (select pr.id from public.practitioners pr
                                where pr.organization_id = p_org and pr.profile_id = auth.uid() and pr.is_active);
  end if;
  if not found then
    raise exception 'Visit not found among your assigned visits' using errcode = 'P0002';
  end if;
  if v_appt.status not in ('in_consultation', 'completed') then
    raise exception 'Clinical notes are available only for visits in consultation or completed' using errcode = '55000';
  end if;
  return v_appt;
end $$;
revoke all on function app_security.clinical_note_visit(uuid, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Note operations (private definers)
-- ---------------------------------------------------------------------
create function app_security.get_clinical_note(p_org uuid, p_appointment uuid)
returns table (appointment_id uuid, clinician_note text, patient_summary text, follow_up text, updated_at timestamptz, published_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_appt public.appointments;
begin
  v_appt := app_security.clinical_note_visit(p_org, p_appointment, false);
  return query
    select n.appointment_id, n.clinician_note, n.patient_summary, n.follow_up, n.updated_at, n.published_at
    from public.clinical_notes n
    where n.appointment_id = v_appt.id and n.organization_id = v_appt.organization_id;
end $$;

create function app_security.save_clinical_note_draft(p_org uuid, p_appointment uuid, p_clinician_note text, p_patient_summary text, p_follow_up text, p_expected timestamptz)
returns table (appointment_id uuid, clinician_note text, patient_summary text, follow_up text, updated_at timestamptz, published_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_appt public.appointments;
  v_id uuid; v_rev timestamptz; v_pub timestamptz; v_created boolean := false;
  v_note text := btrim(coalesce(p_clinician_note, ''), E' \t\n\r\f');
  v_sum text := btrim(coalesce(p_patient_summary, ''), E' \t\n\r\f');
  v_fu text := btrim(coalesce(p_follow_up, ''), E' \t\n\r\f');
begin
  v_appt := app_security.clinical_note_visit(p_org, p_appointment, true);

  if length(v_note) < 1 or length(v_note) > 10000 then
    raise exception 'The clinician note must contain between 1 and 10000 characters' using errcode = '22023';
  end if;
  if length(v_sum) > 3000 then
    raise exception 'The patient summary must not exceed 3000 characters' using errcode = '22023';
  end if;
  if length(v_fu) > 2000 then
    raise exception 'The follow-up must not exceed 2000 characters' using errcode = '22023';
  end if;

  select n.id, n.updated_at, n.published_at into v_id, v_rev, v_pub
  from public.clinical_notes n where n.appointment_id = v_appt.id for update of n;

  if not found then
    if p_expected is not null then
      raise exception 'This note has changed since it was loaded. Reload it and try again' using errcode = 'PT409';
    end if;
    v_id := gen_random_uuid();
    insert into public.clinical_notes (id, organization_id, appointment_id, patient_id, practitioner_id, clinician_note, patient_summary, follow_up)
    values (v_id, v_appt.organization_id, v_appt.id, v_appt.patient_id, v_appt.practitioner_id, v_note, v_sum, v_fu);
    v_created := true;
  else
    if v_pub is not null then
      raise exception 'This note is published and can no longer be changed' using errcode = '55006';
    end if;
    if p_expected is null or p_expected is distinct from v_rev then
      raise exception 'This note has changed since it was loaded. Reload it and try again' using errcode = 'PT409';
    end if;
    update public.clinical_notes n
    set clinician_note = v_note, patient_summary = v_sum, follow_up = v_fu
    where n.id = v_id;
  end if;

  perform app_security.log_audit(v_appt.organization_id, 'clinical_note.draft_saved', 'clinical_note', v_id::text,
    jsonb_build_object('appointment_id', v_appt.id, 'created', v_created));

  return query
    select n.appointment_id, n.clinician_note, n.patient_summary, n.follow_up, n.updated_at, n.published_at
    from public.clinical_notes n where n.id = v_id;
end $$;

create function app_security.publish_clinical_note(p_org uuid, p_appointment uuid, p_expected timestamptz)
returns table (appointment_id uuid, clinician_note text, patient_summary text, follow_up text, updated_at timestamptz, published_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_appt public.appointments;
  v_id uuid; v_rev timestamptz; v_pub timestamptz; v_sum text;
begin
  v_appt := app_security.clinical_note_visit(p_org, p_appointment, true);
  if v_appt.status <> 'completed' then
    raise exception 'A note can be published only after the visit is completed' using errcode = '55000';
  end if;

  select n.id, n.updated_at, n.published_at, n.patient_summary into v_id, v_rev, v_pub, v_sum
  from public.clinical_notes n where n.appointment_id = v_appt.id for update of n;
  if not found then
    raise exception 'There is no saved note for this visit' using errcode = 'P0002';
  end if;
  if v_pub is not null then
    raise exception 'This note is already published' using errcode = '55006';
  end if;
  if p_expected is null or p_expected is distinct from v_rev then
    raise exception 'This note has changed since it was loaded. Reload it and try again' using errcode = 'PT409';
  end if;
  if length(btrim(v_sum)) < 1 then
    raise exception 'A patient summary is required before publishing' using errcode = '22023';
  end if;

  update public.clinical_notes n set published_at = clock_timestamp() where n.id = v_id;

  insert into public.published_visit_summaries (appointment_id, organization_id, patient_id, summary, follow_up, published_at)
  select n.appointment_id, n.organization_id, n.patient_id, n.patient_summary, n.follow_up, n.published_at
  from public.clinical_notes n where n.id = v_id;

  perform app_security.log_audit(v_appt.organization_id, 'clinical_note.published', 'clinical_note', v_id::text,
    jsonb_build_object('appointment_id', v_appt.id));

  return query
    select n.appointment_id, n.clinician_note, n.patient_summary, n.follow_up, n.updated_at, n.published_at
    from public.clinical_notes n where n.id = v_id;
end $$;

create function app_security.list_published_visit_summaries(p_org uuid)
returns table (appointment_id uuid, patient_id uuid, summary text, follow_up text, published_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null or p_org is null
     or not app_security.has_org_role(p_org, array['patient']::public.app_role[])
     or not exists (select 1 from public.organizations o where o.id = p_org and o.is_fictional) then
    raise exception 'You are not allowed to view visit summaries' using errcode = '42501';
  end if;
  return query
    select s.appointment_id, s.patient_id, s.summary, s.follow_up, s.published_at
    from public.published_visit_summaries s
    join public.patients p on p.id = s.patient_id and p.organization_id = s.organization_id
    where s.organization_id = p_org and p.profile_id = auth.uid()
    order by s.published_at desc;
end $$;

revoke all on function app_security.get_clinical_note(uuid, uuid) from public, anon, authenticated;
revoke all on function app_security.save_clinical_note_draft(uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function app_security.publish_clinical_note(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function app_security.list_published_visit_summaries(uuid) from public, anon, authenticated;
grant execute on function app_security.get_clinical_note(uuid, uuid) to authenticated;
grant execute on function app_security.save_clinical_note_draft(uuid, uuid, text, text, text, timestamptz) to authenticated;
grant execute on function app_security.publish_clinical_note(uuid, uuid, timestamptz) to authenticated;
grant execute on function app_security.list_published_visit_summaries(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Public invoker wrappers (the only objects the Data API exposes)
-- ---------------------------------------------------------------------
create function public.get_clinical_note(p_organization_id uuid, p_appointment_id uuid)
returns table (appointment_id uuid, clinician_note text, patient_summary text, follow_up text, updated_at timestamptz, published_at timestamptz)
language sql set search_path = '' as $$ select * from app_security.get_clinical_note(p_organization_id, p_appointment_id) $$;

create function public.save_clinical_note_draft(p_organization_id uuid, p_appointment_id uuid, p_clinician_note text, p_patient_summary text, p_follow_up text, p_expected_updated_at timestamptz)
returns table (appointment_id uuid, clinician_note text, patient_summary text, follow_up text, updated_at timestamptz, published_at timestamptz)
language sql set search_path = '' as $$ select * from app_security.save_clinical_note_draft(p_organization_id, p_appointment_id, p_clinician_note, p_patient_summary, p_follow_up, p_expected_updated_at) $$;

create function public.publish_clinical_note(p_organization_id uuid, p_appointment_id uuid, p_expected_updated_at timestamptz)
returns table (appointment_id uuid, clinician_note text, patient_summary text, follow_up text, updated_at timestamptz, published_at timestamptz)
language sql set search_path = '' as $$ select * from app_security.publish_clinical_note(p_organization_id, p_appointment_id, p_expected_updated_at) $$;

create function public.list_published_visit_summaries(p_organization_id uuid)
returns table (appointment_id uuid, patient_id uuid, summary text, follow_up text, published_at timestamptz)
language sql stable set search_path = '' as $$ select * from app_security.list_published_visit_summaries(p_organization_id) $$;

revoke all on function public.get_clinical_note(uuid, uuid) from public, anon;
revoke all on function public.save_clinical_note_draft(uuid, uuid, text, text, text, timestamptz) from public, anon;
revoke all on function public.publish_clinical_note(uuid, uuid, timestamptz) from public, anon;
revoke all on function public.list_published_visit_summaries(uuid) from public, anon;
grant execute on function public.get_clinical_note(uuid, uuid) to authenticated;
grant execute on function public.save_clinical_note_draft(uuid, uuid, text, text, text, timestamptz) to authenticated;
grant execute on function public.publish_clinical_note(uuid, uuid, timestamptz) to authenticated;
grant execute on function public.list_published_visit_summaries(uuid) to authenticated;

-- =====================================================================
-- Self-checks on temporary fixtures (rolled back). The migration fails if any check fails.
-- =====================================================================
create function app_security.zz_expect(p_label text, p_sub uuid, p_sql text, p_expected text)
returns void language plpgsql set search_path = '' as $$
declare v_state text := '00000';
begin
  perform set_config('request.jwt.claims', case when p_sub is null then '' else json_build_object('sub', p_sub)::text end, true);
  begin
    execute p_sql;
  exception when others then get stacked diagnostics v_state = returned_sqlstate;
  end;
  if v_state <> p_expected then
    raise exception 'CHECK FAILED: % (expected %, got %)', p_label, p_expected, v_state using errcode = 'ZZ001';
  end if;
end $$;
revoke all on function app_security.zz_expect(text, uuid, text, text) from public, anon, authenticated;

do $checks$
declare
  v_ids uuid[]; v_doc uuid; v_doc2 uuid; v_pat uuid; v_pat2 uuid; v_ops uuid;
  v_b uuid := gen_random_uuid(); v_c uuid := gen_random_uuid(); v_d uuid := gen_random_uuid();
  v_db uuid := gen_random_uuid(); v_dc uuid := gen_random_uuid(); v_dd uuid := gen_random_uuid();
  v_pr uuid := gen_random_uuid(); v_pr2 uuid := gen_random_uuid(); v_prc uuid := gen_random_uuid(); v_prd uuid := gen_random_uuid();
  v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid();
  v_a1 uuid := gen_random_uuid(); v_a2 uuid := gen_random_uuid(); v_a3 uuid := gen_random_uuid(); v_a4 uuid := gen_random_uuid();
  v_tz text := 'Asia/Kolkata'; v_d0 timestamptz;
  v_r1 timestamptz; v_r2 timestamptz; v_r3 timestamptz; v_r4 timestamptz; v_r5 timestamptz; v_pub timestamptz;
  v_n bigint; v_role text; v_ok text := '00000';
  s_get text := 'select * from public.get_clinical_note(%L, %L)';
  s_save text := 'select * from public.save_clinical_note_draft(%L, %L, %L, %L, %L, %L)';
  s_pub text := 'select * from public.publish_clinical_note(%L, %L, %L)';
  s_list text := 'select * from public.list_published_visit_summaries(%L)';
begin
  select array_agg(id order by id) into v_ids from (select id from public.profiles order by id limit 5) s;
  if coalesce(cardinality(v_ids), 0) < 5 then
    raise notice 'Clinical documentation checks skipped: five existing accounts are needed';
    return;
  end if;
  v_doc := v_ids[1]; v_doc2 := v_ids[2]; v_pat := v_ids[3]; v_pat2 := v_ids[4]; v_ops := v_ids[5];
  v_d0 := ((now() at time zone v_tz)::date)::timestamp at time zone v_tz;

  begin
    insert into public.organizations (id, slug, name, is_fictional) values
      (v_b, 'zz-notes-selftest-b', 'Selftest B (fictional)', true),
      (v_c, 'zz-notes-selftest-c', 'Selftest C (fictional)', true),
      (v_d, 'zz-notes-selftest-d', 'Selftest D', false);
    insert into public.clinic_settings (organization_id, clinic_name, timezone) values (v_b, 'Selftest B', v_tz);
    insert into public.organization_memberships (organization_id, profile_id, role, is_active) values
      (v_b, v_doc, 'doctor', true), (v_b, v_doc2, 'doctor', true), (v_b, v_pat, 'patient', true),
      (v_b, v_pat2, 'patient', true), (v_b, v_ops, 'operations_staff', true),
      (v_c, v_doc, 'doctor', true), (v_d, v_doc, 'doctor', true);
    insert into public.departments (id, organization_id, name, code) values
      (v_db, v_b, 'Selftest', 'ZZT'), (v_dc, v_c, 'Selftest', 'ZZT'), (v_dd, v_d, 'Selftest', 'ZZT');
    insert into public.practitioners (id, organization_id, department_id, profile_id, display_name, specialty) values
      (v_pr, v_b, v_db, v_doc, 'Selftest Doctor', 'Selftest'), (v_pr2, v_b, v_db, v_doc2, 'Selftest Doctor Two', 'Selftest'),
      (v_prc, v_c, v_dc, v_doc, 'Selftest Doctor C', 'Selftest'), (v_prd, v_d, v_dd, v_doc, 'Selftest Doctor D', 'Selftest');
    insert into public.patients (id, organization_id, profile_id, medical_record_number, full_name, dob, registration_status) values
      (v_p1, v_b, v_pat, 'ZZ-1', 'Selftest Patient One', date '1990-01-01', 'Complete'),
      (v_p2, v_b, v_pat2, 'ZZ-2', 'Selftest Patient Two', date '1990-01-01', 'Complete');
    insert into public.appointments (id, organization_id, patient_id, practitioner_id, department_id, time_range, appointment_type, status, queue_token) values
      (v_a1, v_b, v_p1, v_pr,  v_db, tstzrange(v_d0 + interval '9 hours',  v_d0 + interval '9 hours 30 minutes',  '[)'), 'Selftest', 'in_consultation', 'Q-001'),
      (v_a2, v_b, v_p1, v_pr,  v_db, tstzrange(v_d0 + interval '10 hours', v_d0 + interval '10 hours 30 minutes', '[)'), 'Selftest', 'completed', 'Q-002'),
      (v_a3, v_b, v_p2, v_pr,  v_db, tstzrange(v_d0 + interval '11 hours', v_d0 + interval '11 hours 30 minutes', '[)'), 'Selftest', 'scheduled', null),
      (v_a4, v_b, v_p2, v_pr2, v_db, tstzrange(v_d0 + interval '12 hours', v_d0 + interval '12 hours 30 minutes', '[)'), 'Selftest', 'completed', 'Q-003');

    -- Role and organisation isolation before any note exists
    perform app_security.zz_expect('signed-out load', null, format(s_get, v_b, v_a1), '42501');
    perform app_security.zz_expect('operations load', v_ops, format(s_get, v_b, v_a1), '42501');
    perform app_security.zz_expect('patient load of own visit note', v_pat, format(s_get, v_b, v_a1), '42501');
    perform app_security.zz_expect('other doctor load', v_doc2, format(s_get, v_b, v_a1), 'P0002');
    perform app_security.zz_expect('scheduled visit load', v_doc, format(s_get, v_b, v_a3), '55000');
    perform app_security.zz_expect('visit through another organisation', v_doc, format(s_get, v_c, v_a1), 'P0002');
    perform app_security.zz_expect('non-fictional organisation', v_doc, format(s_get, v_d, v_a1), '42501');
    perform app_security.zz_expect('non-member organisation', v_doc2, format(s_get, v_c, v_a1), '42501');
    perform app_security.zz_expect('assigned doctor load', v_doc, format(s_get, v_b, v_a1), v_ok);
    perform app_security.zz_expect('blank note', v_doc, format(s_save, v_b, v_a1, '   ', '', '', null), '22023');
    perform app_security.zz_expect('note too long', v_doc, format(s_save, v_b, v_a1, repeat('x', 10001), '', '', null), '22023');
    perform app_security.zz_expect('summary too long', v_doc, format(s_save, v_b, v_a1, 'x', repeat('x', 3001), '', null), '22023');
    perform app_security.zz_expect('follow-up too long', v_doc, format(s_save, v_b, v_a1, 'x', '', repeat('x', 2001), null), '22023');
    perform app_security.zz_expect('revision given for a missing note', v_doc, format(s_save, v_b, v_a1, 'x', '', '', now()), 'PT409');
    perform app_security.zz_expect('other doctor save', v_doc2, format(s_save, v_b, v_a1, 'x', '', '', null), 'P0002');
    perform app_security.zz_expect('operations save', v_ops, format(s_save, v_b, v_a1, 'x', '', '', null), '42501');
    perform app_security.zz_expect('patient save', v_pat, format(s_save, v_b, v_a1, 'x', '', '', null), '42501');
    perform app_security.zz_expect('signed-out save', null, format(s_save, v_b, v_a1, 'x', '', '', null), '42501');
    perform app_security.zz_expect('scheduled visit save', v_doc, format(s_save, v_b, v_a3, 'x', '', '', null), '55000');
    perform app_security.zz_expect('publish without a note', v_doc, format(s_pub, v_b, v_a2, now()), 'P0002');
    perform app_security.zz_expect('doctor summary list', v_doc, format(s_list, v_b), '42501');
    perform app_security.zz_expect('operations summary list', v_ops, format(s_list, v_b), '42501');
    perform app_security.zz_expect('signed-out summary list', null, format(s_list, v_b), '42501');
    perform app_security.zz_expect('patient list in another organisation', v_pat, format(s_list, v_c), '42501');

    foreach v_role in array array['management', 'administrator'] loop
      update public.organization_memberships set role = v_role::public.app_role where organization_id = v_b and profile_id = v_ops;
      perform app_security.zz_expect(v_role || ' load', v_ops, format(s_get, v_b, v_a1), '42501');
      perform app_security.zz_expect(v_role || ' save', v_ops, format(s_save, v_b, v_a1, 'x', '', '', null), '42501');
      perform app_security.zz_expect(v_role || ' publish', v_ops, format(s_pub, v_b, v_a2, now()), '42501');
      perform app_security.zz_expect(v_role || ' summary list', v_ops, format(s_list, v_b), '42501');
    end loop;

    update public.organization_memberships set is_active = false where organization_id = v_b and profile_id = v_doc;
    perform app_security.zz_expect('inactive membership', v_doc, format(s_get, v_b, v_a1), '42501');
    update public.organization_memberships set is_active = true where organization_id = v_b and profile_id = v_doc;
    update public.practitioners set is_active = false where id = v_pr;
    perform app_security.zz_expect('inactive practitioner', v_doc, format(s_get, v_b, v_a1), '42501');
    update public.practitioners set is_active = true where id = v_pr;

    if exists (select 1 from public.clinical_notes n where n.organization_id in (v_b, v_c, v_d))
       or exists (select 1 from public.audit_logs l where l.organization_id in (v_b, v_c, v_d) and l.action like 'clinical_note.%') then
      raise exception 'CHECK FAILED: a refused request left a note or audit entry' using errcode = 'ZZ001';
    end if;

    -- Draft saves and revisions
    perform set_config('request.jwt.claims', json_build_object('sub', v_doc)::text, true);
    select count(*) into v_n from public.get_clinical_note(v_b, v_a1);
    if v_n <> 0 then raise exception 'CHECK FAILED: load before save should return nothing' using errcode = 'ZZ001'; end if;
    select t.updated_at into v_r1 from public.save_clinical_note_draft(v_b, v_a1, '  ZZNOTE internal  ', '', '', null) t;
    perform app_security.zz_expect('second insert without revision', v_doc, format(s_save, v_b, v_a1, 'x', '', '', null), 'PT409');
    select t.updated_at into v_r2 from public.save_clinical_note_draft(v_b, v_a1, 'ZZNOTE internal two', 'ZZSUM one', 'ZZFU one', v_r1) t;
    if v_r1 is null or v_r2 is null or v_r2 <= v_r1 or v_r2 <> date_trunc('milliseconds', v_r2) then
      raise exception 'CHECK FAILED: the revision did not advance' using errcode = 'ZZ001';
    end if;
    perform app_security.zz_expect('stale revision save', v_doc, format(s_save, v_b, v_a1, 'x', '', '', v_r1), 'PT409');
    perform app_security.zz_expect('publish during consultation', v_doc, format(s_pub, v_b, v_a1, v_r2), '55000');
    perform app_security.zz_expect('other doctor load of existing note', v_doc2, format(s_get, v_b, v_a1), 'P0002');
    perform app_security.zz_expect('patient load of existing note', v_pat, format(s_get, v_b, v_a1), '42501');
    perform set_config('request.jwt.claims', json_build_object('sub', v_doc)::text, true);
    select count(*) into v_n from public.get_clinical_note(v_b, v_a1) t
      where t.clinician_note = 'ZZNOTE internal two' and t.patient_summary = 'ZZSUM one' and t.updated_at = v_r2 and t.published_at is null;
    if v_n <> 1 then raise exception 'CHECK FAILED: the stored draft does not match the last accepted save' using errcode = 'ZZ001'; end if;
    select count(*) into v_n from public.clinical_notes n
      where n.appointment_id = v_a1 and n.organization_id = v_b and n.patient_id = v_p1 and n.practitioner_id = v_pr;
    if v_n <> 1 then raise exception 'CHECK FAILED: note identity was not derived from the visit' using errcode = 'ZZ001'; end if;

    -- Publication
    select t.updated_at into v_r3 from public.save_clinical_note_draft(v_b, v_a2, 'ZZNOTE visit two', '', '', null) t;
    perform app_security.zz_expect('publish with blank summary', v_doc, format(s_pub, v_b, v_a2, v_r3), '22023');
    perform set_config('request.jwt.claims', json_build_object('sub', v_doc)::text, true);
    select t.updated_at into v_r4 from public.save_clinical_note_draft(v_b, v_a2, 'ZZNOTE visit two', 'ZZSUM two', 'ZZFU two', v_r3) t;
    perform app_security.zz_expect('publish with stale revision', v_doc, format(s_pub, v_b, v_a2, v_r3), 'PT409');
    perform app_security.zz_expect('publish without revision', v_doc, format(s_pub, v_b, v_a2, null), 'PT409');
    perform app_security.zz_expect('other doctor publish', v_doc2, format(s_pub, v_b, v_a2, v_r4), 'P0002');
    perform app_security.zz_expect('operations publish', v_ops, format(s_pub, v_b, v_a2, v_r4), '42501');
    perform app_security.zz_expect('patient publish', v_pat, format(s_pub, v_b, v_a2, v_r4), '42501');
    if exists (select 1 from public.published_visit_summaries s where s.organization_id = v_b) then
      raise exception 'CHECK FAILED: a refused publication left a summary' using errcode = 'ZZ001';
    end if;
    perform set_config('request.jwt.claims', json_build_object('sub', v_doc)::text, true);
    select t.updated_at, t.published_at into v_r5, v_pub from public.publish_clinical_note(v_b, v_a2, v_r4) t;
    if v_pub is null or v_r5 <= v_r4 then raise exception 'CHECK FAILED: publication did not stamp the note' using errcode = 'ZZ001'; end if;
    select count(*) into v_n from public.published_visit_summaries s
      where s.appointment_id = v_a2 and s.organization_id = v_b and s.patient_id = v_p1
        and s.summary = 'ZZSUM two' and s.follow_up = 'ZZFU two' and s.published_at = v_pub;
    if v_n <> 1 then raise exception 'CHECK FAILED: the patient-safe summary was not created with the publication' using errcode = 'ZZ001'; end if;

    perform app_security.zz_expect('second publication', v_doc, format(s_pub, v_b, v_a2, v_r5), '55006');
    perform app_security.zz_expect('save after publication', v_doc, format(s_save, v_b, v_a2, 'x', 'y', '', v_r5), '55006');
    perform app_security.zz_expect('direct change of a published note', v_doc, format('update public.clinical_notes set clinician_note = %L where appointment_id = %L', 'x', v_a2), '55006');
    perform app_security.zz_expect('direct removal of a published note', v_doc, format('delete from public.clinical_notes where appointment_id = %L', v_a2), '55006');
    perform app_security.zz_expect('direct change of a summary', v_doc, format('update public.published_visit_summaries set summary = %L where appointment_id = %L', 'x', v_a2), '55006');
    perform app_security.zz_expect('direct removal of a summary', v_doc, format('delete from public.published_visit_summaries where appointment_id = %L', v_a2), '55006');
    perform app_security.zz_expect('moving a draft to another visit', v_doc, format('update public.clinical_notes set appointment_id = %L where appointment_id = %L', v_a3, v_a1), '55006');
    select count(*) into v_n from public.published_visit_summaries s where s.organization_id = v_b;
    if v_n <> 1 then raise exception 'CHECK FAILED: publication was not one-time' using errcode = 'ZZ001'; end if;

    -- Patient projection
    perform set_config('request.jwt.claims', json_build_object('sub', v_pat)::text, true);
    select count(*) into v_n from public.list_published_visit_summaries(v_b) t where t.appointment_id = v_a2 and t.patient_id = v_p1 and t.summary = 'ZZSUM two';
    if v_n <> 1 then raise exception 'CHECK FAILED: the patient cannot see their own published summary' using errcode = 'ZZ001'; end if;
    select count(*) into v_n from public.list_published_visit_summaries(v_b);
    if v_n <> 1 then raise exception 'CHECK FAILED: the patient sees drafts or other summaries' using errcode = 'ZZ001'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', v_pat2)::text, true);
    select count(*) into v_n from public.list_published_visit_summaries(v_b);
    if v_n <> 0 then raise exception 'CHECK FAILED: a patient sees another patient''s summary' using errcode = 'ZZ001'; end if;

    perform set_config('request.jwt.claims', json_build_object('sub', v_doc2)::text, true);
    select t.updated_at into v_r3 from public.save_clinical_note_draft(v_b, v_a4, 'ZZNOTE visit four', 'ZZSUM four', '', null) t;
    perform public.publish_clinical_note(v_b, v_a4, v_r3);
    perform set_config('request.jwt.claims', json_build_object('sub', v_pat2)::text, true);
    select count(*) into v_n from public.list_published_visit_summaries(v_b) t where t.appointment_id = v_a4;
    if v_n <> 1 then raise exception 'CHECK FAILED: second patient cannot see their summary' using errcode = 'ZZ001'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', v_pat)::text, true);
    select count(*) into v_n from public.list_published_visit_summaries(v_b);
    if v_n <> 1 then raise exception 'CHECK FAILED: first patient sees the second patient''s summary' using errcode = 'ZZ001'; end if;

    -- Existing appointment transition still works with a note attached; the draft then publishes
    perform set_config('request.jwt.claims', json_build_object('sub', v_doc)::text, true);
    perform public.transition_appointment(v_a1, 'completed');
    perform public.publish_clinical_note(v_b, v_a1, v_r2);
    perform set_config('request.jwt.claims', json_build_object('sub', v_pat)::text, true);
    select count(*) into v_n from public.list_published_visit_summaries(v_b);
    if v_n <> 2 then raise exception 'CHECK FAILED: completing the visit and publishing did not work' using errcode = 'ZZ001'; end if;

    -- Audit: one entry per successful save/publication, actor recorded, no clinical text
    select count(*) filter (where l.action = 'clinical_note.draft_saved') * 100 + count(*) filter (where l.action = 'clinical_note.published')
      into v_n from public.audit_logs l where l.organization_id = v_b and l.action like 'clinical_note.%';
    if v_n <> 503 then raise exception 'CHECK FAILED: unexpected audit entries (%)', v_n using errcode = 'ZZ001'; end if;
    if exists (select 1 from public.audit_logs l where l.organization_id = v_b and l.action like 'clinical_note.%'
               and (l.actor_profile_id is null or l.actor_role <> 'doctor' or l.resource_id is null
                    or l.metadata::text ~ 'ZZ(NOTE|SUM|FU)' or l.resource_id ~ 'ZZ')) then
      raise exception 'CHECK FAILED: audit entry lacks the actor or contains clinical text' using errcode = 'ZZ001';
    end if;

    raise exception 'rollback fixtures' using errcode = 'ZZ999';
  exception when sqlstate 'ZZ999' then null;
  end;

  -- Structure and privileges
  if exists (select 1 from information_schema.columns c where c.table_schema = 'public'
             and c.table_name = 'published_visit_summaries' and c.column_name not in
               ('appointment_id', 'organization_id', 'patient_id', 'summary', 'follow_up', 'published_at')) then
    raise exception 'CHECK FAILED: the patient projection has unexpected columns' using errcode = 'ZZ001';
  end if;
  if has_table_privilege('anon', 'public.clinical_notes', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.clinical_notes', 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.published_visit_summaries', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.published_visit_summaries', 'select,insert,update,delete')
     or exists (select 1 from pg_class c where c.oid in ('public.clinical_notes'::regclass, 'public.published_visit_summaries'::regclass) and not c.relrowsecurity)
     or exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename in ('clinical_notes', 'published_visit_summaries')) then
    raise exception 'CHECK FAILED: direct table access is wider than intended' using errcode = 'ZZ001';
  end if;
  if exists (
       select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.proname in ('get_clinical_note', 'save_clinical_note_draft', 'publish_clinical_note', 'list_published_visit_summaries', 'clinical_note_visit')
         and n.nspname in ('public', 'app_security')
         and (has_function_privilege('anon', p.oid, 'execute')
              or has_function_privilege('public', p.oid, 'execute')
              or (p.proname <> 'clinical_note_visit' and not has_function_privilege('authenticated', p.oid, 'execute'))
              or (p.proname = 'clinical_note_visit' and has_function_privilege('authenticated', p.oid, 'execute'))
              or (n.nspname = 'public' and p.prosecdef)
              or p.proconfig is null or not ('search_path=""' = any (p.proconfig)))) then
    raise exception 'CHECK FAILED: function privileges or settings are wider than intended' using errcode = 'ZZ001';
  end if;
  if exists (select 1 from public.organizations o where o.slug like 'zz-notes-selftest-%')
     or exists (select 1 from public.clinical_notes) or exists (select 1 from public.published_visit_summaries) then
    raise exception 'CHECK FAILED: fixtures were not rolled back' using errcode = 'ZZ001';
  end if;
end $checks$;

drop function app_security.zz_expect(text, uuid, text, text);