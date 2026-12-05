-- =====================================================================
-- 0012 · M.O.Y.A. Academy — plataforma SaaS de capacitación (multi-tenant)
-- Todas las tablas llevan el prefijo ac_ y org_id. Row Level Security en todas.
-- Los usuarios de la academia NO tienen acceso al CRM: el CRM exige una fila
-- en public.admins (función puede()).
-- =====================================================================

-- ---------- Planes (editables por el Super Admin, sin código) ----------
create table if not exists ac_plans (
  id text primary key,
  name text not null,
  max_employees int not null,
  max_courses int,
  max_departments int,
  features jsonb not null default '{}',
  price_monthly numeric(10,2) not null default 0,
  price_yearly numeric(10,2) not null default 0,
  price_extra_employee numeric(10,2) not null default 0,
  trial_days int not null default 14,
  position int not null default 0
);

create table if not exists ac_platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists ac_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text,
  status text not null default 'trialing' check (status in ('trialing','active','past_due','restricted','canceled')),
  plan_id text not null default 'starter' references ac_plans(id),
  billing_interval text not null default 'month' check (billing_interval in ('month','year')),
  extra_employees int not null default 0,
  trial_ends_at timestamptz,
  period_end timestamptz,
  settings jsonb not null default '{"reminder_days_before":7,"overdue_every_days":3,"overdue_max":3,"lang":"en"}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists ac_departments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (org_id, name)
);

create table if not exists ac_positions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  department_id uuid references ac_departments(id) on delete set null,
  title text not null,
  level int not null default 1,
  unique (org_id, title)
);

create table if not exists ac_employees (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  role text not null default 'employee' check (role in ('owner','admin','manager','employee')),
  department_id uuid references ac_departments(id) on delete set null,
  position_id uuid references ac_positions(id) on delete set null,
  full_name text not null,
  email text not null,
  status text not null default 'invited' check (status in ('invited','active','inactive')),
  hired_on date default current_date,
  created_at timestamptz not null default now(),
  unique (org_id, email)
);
create index if not exists ac_employees_user on ac_employees(user_id);

create table if not exists ac_employee_history (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  employee_id uuid not null references ac_employees(id) on delete cascade,
  department_id uuid references ac_departments(id) on delete set null,
  position_id uuid references ac_positions(id) on delete set null,
  valid_from timestamptz not null default now(),
  valid_to timestamptz
);

create table if not exists ac_invitations (
  token uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  employee_id uuid not null references ac_employees(id) on delete cascade,
  email text not null,
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- Learning Engine ----------
create table if not exists ac_courses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  title text not null,
  description text,
  category text,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  passing_score int not null default 80 check (passing_score between 1 and 100),
  max_attempts int default 3,
  issues_certificate boolean not null default true,
  cert_valid_months int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ac_modules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  course_id uuid not null references ac_courses(id) on delete cascade,
  title text not null,
  position int not null default 0
);

create table if not exists ac_lessons (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  module_id uuid not null references ac_modules(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('video','text','document','quiz')),
  body text,
  video_url text,
  file_path text,
  file_name text,
  is_required boolean not null default true,
  position int not null default 0
);

-- Preguntas visibles para el empleado (sin la respuesta)
create table if not exists ac_questions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  lesson_id uuid not null references ac_lessons(id) on delete cascade,
  prompt text not null,
  options jsonb not null default '[]',
  position int not null default 0
);
-- Respuestas correctas: solo las ve quien administra cursos
create table if not exists ac_answer_keys (
  question_id uuid primary key references ac_questions(id) on delete cascade,
  org_id uuid not null references ac_orgs(id) on delete cascade,
  correct int not null
);

create table if not exists ac_enrollments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  employee_id uuid not null references ac_employees(id) on delete cascade,
  course_id uuid not null references ac_courses(id) on delete cascade,
  source text not null default 'manual',
  due_date date,
  status text not null default 'assigned' check (status in ('assigned','in_progress','completed','overdue')),
  last_lesson_id uuid references ac_lessons(id) on delete set null,
  assigned_by uuid references auth.users(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (employee_id, course_id)
);

create table if not exists ac_lesson_progress (
  org_id uuid not null references ac_orgs(id) on delete cascade,
  enrollment_id uuid not null references ac_enrollments(id) on delete cascade,
  lesson_id uuid not null references ac_lessons(id) on delete cascade,
  state text not null check (state in ('viewed','passed')),
  completed_at timestamptz not null default now(),
  primary key (enrollment_id, lesson_id)
);

create table if not exists ac_attempts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  lesson_id uuid not null references ac_lessons(id) on delete cascade,
  employee_id uuid not null references ac_employees(id) on delete cascade,
  answers jsonb not null,
  score int not null,
  passed boolean not null,
  created_at timestamptz not null default now()
);

create table if not exists ac_certificates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  employee_id uuid not null references ac_employees(id) on delete cascade,
  course_id uuid references ac_courses(id) on delete set null,
  title text not null,
  number text not null unique,
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz
);

create table if not exists ac_position_programs (
  org_id uuid not null references ac_orgs(id) on delete cascade,
  position_id uuid not null references ac_positions(id) on delete cascade,
  course_id uuid not null references ac_courses(id) on delete cascade,
  due_days int not null default 30,
  primary key (position_id, course_id)
);

-- ---------- Career Blueprint ----------
create table if not exists ac_career_paths (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  department_id uuid references ac_departments(id) on delete set null,
  name text not null
);
create table if not exists ac_career_levels (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  path_id uuid not null references ac_career_paths(id) on delete cascade,
  position_id uuid references ac_positions(id) on delete set null,
  title text not null,
  rank int not null default 1
);
create table if not exists ac_career_reqs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  level_id uuid not null references ac_career_levels(id) on delete cascade,
  kind text not null check (kind in ('course','certification')),
  course_id uuid not null references ac_courses(id) on delete cascade
);

-- ---------- Data & Intelligence ----------
create table if not exists ac_notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references ac_orgs(id) on delete cascade,
  employee_id uuid references ac_employees(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ac_notifications_emp on ac_notifications(employee_id, created_at desc);

create table if not exists ac_audit (
  id bigint generated always as identity primary key,
  org_id uuid references ac_orgs(id) on delete cascade,
  actor uuid,
  action text not null,
  entity_id uuid,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists ac_enroll_org on ac_enrollments(org_id, status);
create index if not exists ac_enroll_emp on ac_enrollments(employee_id);
create index if not exists ac_cert_org on ac_certificates(org_id, expires_at);
create index if not exists ac_lessons_mod on ac_lessons(module_id, position);
create index if not exists ac_modules_course on ac_modules(course_id, position);

-- =====================================================================
-- Funciones de seguridad
-- =====================================================================
create or replace function ac_is_platform() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ac_platform_admins where user_id = auth.uid())
$$;

create or replace function ac_my_orgs() returns setof uuid
language sql stable security definer set search_path = public as $$
  select org_id from ac_employees where user_id = auth.uid() and status = 'active'
$$;

create or replace function ac_me(p_org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from ac_employees where user_id = auth.uid() and org_id = p_org and status = 'active' limit 1
$$;

create or replace function ac_role(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from ac_employees where user_id = auth.uid() and org_id = p_org and status = 'active' limit 1
$$;

-- owner/admin: todo · manager: ver personas y reportes, asignar
create or replace function ac_is_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(ac_role(p_org) in ('owner','admin'), false)
$$;
create or replace function ac_is_staff(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(ac_role(p_org) in ('owner','admin','manager'), false)
$$;

-- Suscripción al día = se puede escribir. Vencida = solo lectura, nada se borra.
create or replace function ac_writable(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ac_orgs where id = p_org and status in ('trialing','active','past_due'))
$$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['ac_plans','ac_platform_admins','ac_orgs','ac_departments','ac_positions','ac_employees',
    'ac_employee_history','ac_invitations','ac_courses','ac_modules','ac_lessons','ac_questions','ac_answer_keys',
    'ac_enrollments','ac_lesson_progress','ac_attempts','ac_certificates','ac_position_programs','ac_career_paths',
    'ac_career_levels','ac_career_reqs','ac_notifications','ac_audit']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

create policy ac_plans_read on ac_plans for select to anon, authenticated using (true);
create policy ac_plans_write on ac_plans for all to authenticated using (ac_is_platform()) with check (ac_is_platform());
create policy ac_padm_read on ac_platform_admins for select to authenticated using (user_id = auth.uid() or ac_is_platform());

create policy ac_orgs_read on ac_orgs for select to authenticated using (id in (select ac_my_orgs()) or ac_is_platform());
create policy ac_orgs_update on ac_orgs for update to authenticated using (ac_is_admin(id)) with check (ac_is_admin(id));

-- Estructura de la empresa y contenido: lo lee toda la organización; lo edita admin
do $$
declare t text;
begin
  foreach t in array array['ac_departments','ac_positions','ac_modules','ac_lessons','ac_questions',
    'ac_position_programs','ac_career_paths','ac_career_levels','ac_career_reqs']
  loop
    execute format('create policy %1$s_read on %1$I for select to authenticated using (org_id in (select ac_my_orgs()))', t);
    execute format('create policy %1$s_write on %1$I for all to authenticated using (ac_is_admin(org_id) and ac_writable(org_id)) with check (ac_is_admin(org_id) and ac_writable(org_id))', t);
  end loop;
end $$;

-- Cursos: el empleado solo ve los publicados
create policy ac_courses_read on ac_courses for select to authenticated using (
  org_id in (select ac_my_orgs()) and (status = 'published' or ac_is_staff(org_id)));
create policy ac_courses_write on ac_courses for all to authenticated
  using (ac_is_admin(org_id) and ac_writable(org_id)) with check (ac_is_admin(org_id) and ac_writable(org_id));

create policy ac_keys_admin on ac_answer_keys for all to authenticated
  using (ac_is_admin(org_id)) with check (ac_is_admin(org_id) and ac_writable(org_id));

-- Personas
create policy ac_emp_read on ac_employees for select to authenticated using (
  user_id = auth.uid() or ac_is_staff(org_id));
create policy ac_emp_write on ac_employees for all to authenticated
  using (ac_is_admin(org_id) and ac_writable(org_id)) with check (ac_is_admin(org_id) and ac_writable(org_id));
create policy ac_hist_read on ac_employee_history for select to authenticated using (
  employee_id = ac_me(org_id) or ac_is_staff(org_id));
create policy ac_inv_admin on ac_invitations for all to authenticated
  using (ac_is_admin(org_id)) with check (ac_is_admin(org_id) and ac_writable(org_id));

-- Aprendizaje: lo mío, o lo de la empresa si soy staff
create policy ac_enr_read on ac_enrollments for select to authenticated using (
  employee_id = ac_me(org_id) or ac_is_staff(org_id));
create policy ac_enr_write on ac_enrollments for all to authenticated
  using (ac_is_staff(org_id) and ac_writable(org_id)) with check (ac_is_staff(org_id) and ac_writable(org_id));
create policy ac_prog_read on ac_lesson_progress for select to authenticated using (
  ac_is_staff(org_id) or enrollment_id in (select id from ac_enrollments e where e.employee_id = ac_me(e.org_id)));
create policy ac_att_read on ac_attempts for select to authenticated using (employee_id = ac_me(org_id) or ac_is_staff(org_id));
create policy ac_cert_read on ac_certificates for select to authenticated using (employee_id = ac_me(org_id) or ac_is_staff(org_id));
create policy ac_cert_admin on ac_certificates for update to authenticated using (ac_is_admin(org_id)) with check (ac_is_admin(org_id));
-- lesson_progress, attempts y certificates se escriben SOLO con las funciones del servidor

create policy ac_notif_read on ac_notifications for select to authenticated using (employee_id = ac_me(org_id) or (employee_id is null and ac_is_staff(org_id)));
create policy ac_notif_mark on ac_notifications for update to authenticated using (employee_id = ac_me(org_id)) with check (employee_id = ac_me(org_id));
create policy ac_audit_read on ac_audit for select to authenticated using (ac_is_admin(org_id));

-- =====================================================================
-- Utilidades internas
-- =====================================================================
create or replace function ac_log(p_org uuid, p_action text, p_entity uuid, p_data jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into ac_audit (org_id, actor, action, entity_id, data) values (p_org, auth.uid(), p_action, p_entity, coalesce(p_data,'{}'))
$$;

create or replace function ac_notify(p_org uuid, p_emp uuid, p_kind text, p_title text, p_body text, p_link text, p_key text)
returns void language sql security definer set search_path = public as $$
  insert into ac_notifications (org_id, employee_id, kind, title, body, link, dedupe_key)
  values (p_org, p_emp, p_kind, p_title, p_body, p_link, p_key) on conflict (dedupe_key) do nothing
$$;

-- Límite de empleados del plan (+ adicionales contratados)
create or replace function ac_check_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int; n int;
begin
  if new.status = 'inactive' then return new; end if;
  if tg_op = 'UPDATE' and old.status <> 'inactive' then return new; end if;
  select p.max_employees + o.extra_employees into lim from ac_orgs o join ac_plans p on p.id = o.plan_id where o.id = new.org_id;
  select count(*) into n from ac_employees where org_id = new.org_id and status <> 'inactive' and id <> new.id;
  if n >= lim then
    raise exception 'PLAN_LIMIT: your plan allows % employees. Upgrade your plan or deactivate someone.', lim;
  end if;
  return new;
end $$;
create trigger ac_employees_limit before insert or update of status on ac_employees
  for each row execute function ac_check_limit();

-- Cambio de departamento/puesto: historial + programa de entrenamiento del puesto
create or replace function ac_on_position() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.department_id is not distinct from old.department_id
     and new.position_id is not distinct from old.position_id then return new; end if;
  update ac_employee_history set valid_to = now() where employee_id = new.id and valid_to is null;
  insert into ac_employee_history (org_id, employee_id, department_id, position_id)
  values (new.org_id, new.id, new.department_id, new.position_id);
  if new.position_id is not null then
    insert into ac_enrollments (org_id, employee_id, course_id, source, due_date)
    select new.org_id, new.id, pp.course_id, 'position', current_date + pp.due_days
    from ac_position_programs pp join ac_courses c on c.id = pp.course_id and c.status = 'published'
    where pp.position_id = new.position_id
    on conflict (employee_id, course_id) do nothing;
  end if;
  return new;
end $$;
create trigger ac_employees_position after insert or update of department_id, position_id on ac_employees
  for each row execute function ac_on_position();

-- Asignación → aparece en el dashboard + notificación
create or replace function ac_on_enrollment() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  select title into t from ac_courses where id = new.course_id;
  perform ac_notify(new.org_id, new.employee_id, 'assignment', 'New training assigned: ' || t,
    case when new.due_date is null then null else 'Due ' || to_char(new.due_date, 'Mon DD, YYYY') end,
    'course/' || new.course_id, 'assign:' || new.id);
  return new;
end $$;
create trigger ac_enrollments_new after insert on ac_enrollments for each row execute function ac_on_enrollment();

-- =====================================================================
-- API: registro y organización
-- =====================================================================

-- Lo llama la función Edge (service role) al registrar una empresa
create or replace function ac_bootstrap_org(p_user uuid, p_email text, p_name text, p_company text, p_industry text)
returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid; d uuid; days int;
begin
  select trial_days into days from ac_plans where id = 'starter';
  insert into ac_orgs (name, industry, status, plan_id, trial_ends_at, created_by)
  values (p_company, p_industry, 'trialing', 'starter', now() + make_interval(days => coalesce(days, 14)), p_user)
  returning id into o;
  insert into ac_departments (org_id, name) values (o, 'General') returning id into d;
  insert into ac_employees (org_id, user_id, role, department_id, full_name, email, status)
  values (o, p_user, 'owner', d, p_name, lower(p_email), 'active');
  insert into ac_audit (org_id, actor, action, entity_id) values (o, p_user, 'org.create', o);
  return o;
end $$;
revoke all on function ac_bootstrap_org(uuid,text,text,text,text) from public, anon, authenticated;

-- Contexto del usuario: sus organizaciones y su rol, y si es Super Admin
create or replace function ac_context() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'platform', ac_is_platform(),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object(
        'org_id', o.id, 'org_name', o.name, 'industry', o.industry, 'status', o.status, 'plan_id', o.plan_id,
        'trial_ends_at', o.trial_ends_at, 'employee_id', e.id, 'role', e.role, 'full_name', e.full_name)
        order by o.created_at)
      from ac_employees e join ac_orgs o on o.id = e.org_id
      where e.user_id = auth.uid() and e.status = 'active'), '[]'::jsonb))
$$;

-- Invitar: crea el empleado y devuelve el token del enlace
create or replace function ac_invite(p_org uuid, p_name text, p_email text, p_role text, p_dept uuid, p_pos uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare emp uuid; tok uuid; em text := lower(trim(p_email));
begin
  if not ac_is_admin(p_org) then raise exception 'NOT_ALLOWED'; end if;
  if not ac_writable(p_org) then raise exception 'READ_ONLY: subscription inactive'; end if;
  if p_role not in ('admin','manager','employee') then raise exception 'BAD_ROLE'; end if;
  select id into emp from ac_employees where org_id = p_org and email = em;
  if emp is null then
    insert into ac_employees (org_id, role, department_id, position_id, full_name, email, status)
    values (p_org, p_role, p_dept, p_pos, trim(p_name), em, 'invited') returning id into emp;
  elsif exists (select 1 from ac_employees where id = emp and status = 'active') then
    raise exception 'ALREADY_ACTIVE: this person already has access';
  end if;
  update ac_invitations set expires_at = now() where employee_id = emp and accepted_at is null;
  insert into ac_invitations (org_id, employee_id, email) values (p_org, emp, em) returning token into tok;
  perform ac_log(p_org, 'employee.invite', emp, jsonb_build_object('email', em));
  return tok;
end $$;

-- Datos públicos de una invitación (para la pantalla de aceptar)
create or replace function ac_invitation_info(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('email', i.email, 'full_name', e.full_name, 'org_name', o.name,
    'valid', i.accepted_at is null and i.expires_at > now(),
    'has_account', exists (select 1 from auth.users u where lower(u.email) = i.email))
  from ac_invitations i join ac_employees e on e.id = i.employee_id join ac_orgs o on o.id = i.org_id
  where i.token = p_token
$$;

-- Aceptar estando con sesión iniciada (el correo debe coincidir)
create or replace function ac_accept_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare i ac_invitations%rowtype; em text;
begin
  select lower(email) into em from auth.users where id = auth.uid();
  select * into i from ac_invitations where token = p_token;
  if not found or i.accepted_at is not null or i.expires_at < now() then raise exception 'INVITE_INVALID'; end if;
  if i.email <> em then raise exception 'INVITE_OTHER_EMAIL: this invitation is for %', i.email; end if;
  update ac_employees set user_id = auth.uid(), status = 'active' where id = i.employee_id;
  update ac_invitations set accepted_at = now() where token = p_token;
  insert into ac_audit (org_id, actor, action, entity_id) values (i.org_id, auth.uid(), 'employee.join', i.employee_id);
  return i.org_id;
end $$;

-- Lo usa la función Edge al aceptar sin cuenta previa
create or replace function ac_accept_invite_for(p_token uuid, p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare i ac_invitations%rowtype;
begin
  select * into i from ac_invitations where token = p_token;
  if not found or i.accepted_at is not null or i.expires_at < now() then raise exception 'INVITE_INVALID'; end if;
  update ac_employees set user_id = p_user, status = 'active' where id = i.employee_id;
  update ac_invitations set accepted_at = now() where token = p_token;
  insert into ac_audit (org_id, actor, action, entity_id) values (i.org_id, p_user, 'employee.join', i.employee_id);
  return i.org_id;
end $$;
revoke all on function ac_accept_invite_for(uuid,uuid) from public, anon, authenticated;

-- Asignar un curso a personas, un departamento o un puesto
create or replace function ac_assign(p_org uuid, p_course uuid, p_target text, p_ids uuid[], p_due date)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ac_is_staff(p_org) then raise exception 'NOT_ALLOWED'; end if;
  if not ac_writable(p_org) then raise exception 'READ_ONLY: subscription inactive'; end if;
  if not exists (select 1 from ac_courses where id = p_course and org_id = p_org and status = 'published') then
    raise exception 'COURSE_NOT_PUBLISHED: publish the course before assigning it'; end if;
  with targets as (
    select id from ac_employees where org_id = p_org and status <> 'inactive' and (
      (p_target = 'employees' and id = any(p_ids)) or
      (p_target = 'department' and department_id = any(p_ids)) or
      (p_target = 'position' and position_id = any(p_ids)) or
      (p_target = 'all'))
  ), ins as (
    insert into ac_enrollments (org_id, employee_id, course_id, source, due_date, assigned_by)
    select p_org, t.id, p_course, p_target, p_due, auth.uid() from targets t
    on conflict (employee_id, course_id) do update set due_date = excluded.due_date,
      status = case when ac_enrollments.status = 'overdue' then 'in_progress' else ac_enrollments.status end
    returning 1)
  select count(*) into n from ins;
  perform ac_log(p_org, 'course.assign', p_course, jsonb_build_object('target', p_target, 'count', n));
  return n;
end $$;

-- =====================================================================
-- API: aprendizaje (el empleado nunca escribe directo en progreso/certificados)
-- =====================================================================

-- Cuando se cumplen TODOS los requisitos: curso completado + certificado
create or replace function ac_evaluate(p_enr uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare e ac_enrollments%rowtype; c ac_courses%rowtype; missing int; total int;
begin
  select * into e from ac_enrollments where id = p_enr;
  select * into c from ac_courses where id = e.course_id;
  select count(*), count(*) filter (where p.lesson_id is null or (l.kind = 'quiz' and p.state <> 'passed'))
    into total, missing
  from ac_lessons l join ac_modules m on m.id = l.module_id
  left join ac_lesson_progress p on p.lesson_id = l.id and p.enrollment_id = e.id
  where m.course_id = c.id and l.is_required;
  if total = 0 or missing > 0 then return false; end if;
  if e.status <> 'completed' then
    update ac_enrollments set status = 'completed', completed_at = now() where id = e.id;
  end if;
  if c.issues_certificate and not exists (select 1 from ac_certificates where employee_id = e.employee_id
       and course_id = c.id and revoked_at is null and (expires_at is null or expires_at > now())) then
    insert into ac_certificates (org_id, employee_id, course_id, title, number, expires_at)
    values (e.org_id, e.employee_id, c.id, c.title,
      'MOYA-' || upper(substr(replace(e.org_id::text,'-',''),1,4)) || '-' || upper(substr(md5(random()::text || clock_timestamp()::text),1,8)),
      case when c.cert_valid_months is null then null else now() + make_interval(months => c.cert_valid_months) end);
    perform ac_notify(e.org_id, e.employee_id, 'certificate', 'Certificate earned: ' || c.title, null, 'certificates', 'cert:' || e.id || ':' || now()::date);
  end if;
  return true;
end $$;

-- Encuentra (o crea, si el curso es publicado y el empleado entra por su cuenta) la inscripción
create or replace function ac_enrollment_for(p_lesson uuid) returns ac_enrollments
language plpgsql security definer set search_path = public as $$
declare l_org uuid; l_course uuid; emp uuid; e ac_enrollments%rowtype;
begin
  select l.org_id, m.course_id into l_org, l_course from ac_lessons l join ac_modules m on m.id = l.module_id where l.id = p_lesson;
  emp := ac_me(l_org);
  if emp is null then raise exception 'NOT_ALLOWED'; end if;
  select * into e from ac_enrollments where employee_id = emp and course_id = l_course;
  if not found then
    if not exists (select 1 from ac_courses where id = l_course and status = 'published') then raise exception 'NOT_ALLOWED'; end if;
    insert into ac_enrollments (org_id, employee_id, course_id, source) values (l_org, emp, l_course, 'self') returning * into e;
  end if;
  return e;
end $$;

-- Lección de contenido consumida (video/texto/documento) — NO aprueba evaluaciones
create or replace function ac_mark_viewed(p_lesson uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e ac_enrollments%rowtype; k text; done boolean;
begin
  e := ac_enrollment_for(p_lesson);
  if not ac_writable(e.org_id) then raise exception 'READ_ONLY: subscription inactive'; end if;
  select kind into k from ac_lessons where id = p_lesson;
  if k = 'quiz' then raise exception 'QUIZ_NEEDS_SUBMIT'; end if;
  insert into ac_lesson_progress (org_id, enrollment_id, lesson_id, state) values (e.org_id, e.id, p_lesson, 'viewed')
  on conflict do nothing;
  update ac_enrollments set last_lesson_id = p_lesson, started_at = coalesce(started_at, now()),
    status = case when status in ('assigned') then 'in_progress' else status end where id = e.id;
  done := ac_evaluate(e.id);
  return jsonb_build_object('completed', done);
end $$;

-- Guardar dónde quedó (sin marcar nada)
create or replace function ac_touch(p_lesson uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e ac_enrollments%rowtype;
begin
  e := ac_enrollment_for(p_lesson);
  update ac_enrollments set last_lesson_id = p_lesson, started_at = coalesce(started_at, now()),
    status = case when status = 'assigned' then 'in_progress' else status end where id = e.id;
end $$;

-- Calificación en el servidor: las respuestas correctas nunca llegan al navegador
create or replace function ac_submit_quiz(p_lesson uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e ac_enrollments%rowtype; c ac_courses%rowtype; used int; total int; good int; sc int; ok boolean; done boolean; detail jsonb;
begin
  e := ac_enrollment_for(p_lesson);
  if not ac_writable(e.org_id) then raise exception 'READ_ONLY: subscription inactive'; end if;
  select * into c from ac_courses where id = e.course_id;
  if exists (select 1 from ac_lesson_progress where enrollment_id = e.id and lesson_id = p_lesson and state = 'passed') then
    raise exception 'ALREADY_PASSED'; end if;
  select count(*) into used from ac_attempts where lesson_id = p_lesson and employee_id = e.employee_id;
  if c.max_attempts is not null and used >= c.max_attempts then raise exception 'NO_ATTEMPTS_LEFT'; end if;

  select count(*), count(*) filter (where (p_answers ->> q.id::text)::int = k.correct),
         coalesce(jsonb_object_agg(q.id, (p_answers ->> q.id::text)::int = k.correct), '{}')
    into total, good, detail
  from ac_questions q join ac_answer_keys k on k.question_id = q.id where q.lesson_id = p_lesson;
  if total = 0 then raise exception 'QUIZ_EMPTY'; end if;
  sc := round(good * 100.0 / total); ok := sc >= c.passing_score;

  insert into ac_attempts (org_id, lesson_id, employee_id, answers, score, passed)
  values (e.org_id, p_lesson, e.employee_id, p_answers, sc, ok);
  update ac_enrollments set last_lesson_id = p_lesson, started_at = coalesce(started_at, now()),
    status = case when status = 'assigned' then 'in_progress' else status end where id = e.id;
  if ok then
    insert into ac_lesson_progress (org_id, enrollment_id, lesson_id, state) values (e.org_id, e.id, p_lesson, 'passed')
    on conflict (enrollment_id, lesson_id) do update set state = 'passed', completed_at = now();
  end if;
  done := ac_evaluate(e.id);
  return jsonb_build_object('score', sc, 'passed', ok, 'passing', c.passing_score, 'detail', detail, 'completed', done,
    'attempts_left', case when c.max_attempts is null then null else c.max_attempts - used - 1 end);
end $$;

-- Dar un intento adicional (admin): borra los intentos fallidos de esa evaluación
create or replace function ac_reset_attempts(p_employee uuid, p_lesson uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  select org_id into o from ac_employees where id = p_employee;
  if not ac_is_admin(o) then raise exception 'NOT_ALLOWED'; end if;
  delete from ac_attempts where employee_id = p_employee and lesson_id = p_lesson and not passed;
  perform ac_log(o, 'quiz.reset_attempts', p_employee, jsonb_build_object('lesson', p_lesson));
end $$;

-- Progreso de carrera = requisitos cumplidos / total (no es probabilidad de ascenso)
create or replace function ac_career_progress(p_employee uuid, p_level uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where met) / count(*)) end::int from (
    select case r.kind
      when 'course' then exists (select 1 from ac_enrollments e where e.employee_id = p_employee and e.course_id = r.course_id and e.status = 'completed')
      else exists (select 1 from ac_certificates c where c.employee_id = p_employee and c.course_id = r.course_id and c.revoked_at is null and (c.expires_at is null or c.expires_at > now()))
    end as met
    from ac_career_reqs r where r.level_id = p_level
      and (p_employee = ac_me(r.org_id) or ac_is_staff(r.org_id))) x
$$;

-- Requisitos cumplidos por empleado (para pintar la ruta)
create or replace function ac_career_status(p_org uuid, p_employee uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(r.id, case r.kind
      when 'course' then exists (select 1 from ac_enrollments e where e.employee_id = p_employee and e.course_id = r.course_id and e.status = 'completed')
      else exists (select 1 from ac_certificates c where c.employee_id = p_employee and c.course_id = r.course_id and c.revoked_at is null and (c.expires_at is null or c.expires_at > now())) end), '{}')
  from ac_career_reqs r where r.org_id = p_org and (p_employee = ac_me(p_org) or ac_is_staff(p_org))
$$;

-- Dashboard de la empresa (indicadores)
create or replace function ac_org_stats(p_org uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not ac_is_staff(p_org) then null else jsonb_build_object(
    'employees', (select count(*) from ac_employees where org_id = p_org and status <> 'inactive'),
    'active', (select count(*) from ac_employees where org_id = p_org and status = 'active'),
    'invited', (select count(*) from ac_employees where org_id = p_org and status = 'invited'),
    'courses', (select count(*) from ac_courses where org_id = p_org and status = 'published'),
    'enrollments', (select count(*) from ac_enrollments where org_id = p_org),
    'completed', (select count(*) from ac_enrollments where org_id = p_org and status = 'completed'),
    'overdue', (select count(*) from ac_enrollments where org_id = p_org and status <> 'completed' and due_date < current_date),
    'certs_active', (select count(*) from ac_certificates where org_id = p_org and revoked_at is null and (expires_at is null or expires_at > now())),
    'certs_expiring', (select count(*) from ac_certificates where org_id = p_org and revoked_at is null and expires_at between now() and now() + interval '30 days'),
    'lessons_viewed', (select count(*) from ac_lesson_progress where org_id = p_org),
    'quiz_attempts', (select count(*) from ac_attempts where org_id = p_org),
    'quiz_passed', (select count(*) from ac_attempts where org_id = p_org and passed),
    'avg_score', (select round(avg(score)) from ac_attempts where org_id = p_org)) end
$$;

-- Verificación pública de certificados
create or replace function ac_verify_certificate(p_number text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('holder', e.full_name, 'title', c.title, 'company', o.name, 'issued_at', c.issued_at,
    'expires_at', c.expires_at, 'valid', c.revoked_at is null and (c.expires_at is null or c.expires_at > now()))
  from ac_certificates c join ac_employees e on e.id = c.employee_id join ac_orgs o on o.id = c.org_id
  where c.number = upper(trim(p_number))
$$;
grant execute on function ac_verify_certificate(text) to anon;
grant execute on function ac_invitation_info(uuid) to anon;

-- =====================================================================
-- Super Admin (Moya & Co.): métricas del negocio, sin datos de empleados
-- =====================================================================
create or replace function ac_platform_overview() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not ac_is_platform() then null else jsonb_build_object(
    'companies', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'name', o.name, 'industry', o.industry, 'status', o.status, 'plan_id', o.plan_id,
      'interval', o.billing_interval, 'extra_employees', o.extra_employees,
      'trial_ends_at', o.trial_ends_at, 'period_end', o.period_end, 'created_at', o.created_at,
      'employees', (select count(*) from ac_employees e where e.org_id = o.id and e.status <> 'inactive'),
      'courses', (select count(*) from ac_courses c where c.org_id = o.id),
      'owner_email', (select email from ac_employees e where e.org_id = o.id and e.role = 'owner' limit 1),
      'storage_mb', (select round(coalesce(sum((s.metadata->>'size')::bigint),0) / 1048576.0, 1) from storage.objects s
                     where s.bucket_id = 'academy' and (storage.foldername(s.name))[1] = o.id::text),
      'mrr', case when o.status = 'active' then
        (case o.billing_interval when 'month' then p.price_monthly else round(p.price_yearly / 12, 2) end) + o.extra_employees * p.price_extra_employee
        else 0 end) order by o.created_at desc)
      from ac_orgs o join ac_plans p on p.id = o.plan_id), '[]'),
    'users', (select count(*) from ac_employees where status <> 'inactive')) end
$$;

create or replace function ac_platform_set_org(p_org uuid, p_plan text, p_status text, p_interval text, p_extra int, p_period_end timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not ac_is_platform() then raise exception 'NOT_ALLOWED'; end if;
  update ac_orgs set plan_id = p_plan, status = p_status, billing_interval = p_interval,
    extra_employees = greatest(coalesce(p_extra,0),0), period_end = p_period_end where id = p_org;
  insert into ac_audit (org_id, actor, action, entity_id, data)
  values (p_org, auth.uid(), 'platform.set_subscription', p_org, jsonb_build_object('plan', p_plan, 'status', p_status));
end $$;

-- =====================================================================
-- Tareas programadas (cada hora): vencimientos, renovaciones, pruebas vencidas
-- =====================================================================
create or replace function ac_run_jobs() returns void
language plpgsql security definer set search_path = public as $$
begin
  update ac_enrollments set status = 'overdue'
  where status in ('assigned','in_progress') and due_date < current_date;

  -- Recordatorio antes del vencimiento (una vez) y después cada N días, con máximo
  insert into ac_notifications (org_id, employee_id, kind, title, body, link, dedupe_key)
  select e.org_id, e.employee_id, case when e.due_date < current_date then 'overdue' else 'due_soon' end,
    case when e.due_date < current_date then 'Overdue: ' else 'Due soon: ' end || c.title,
    'Due ' || to_char(e.due_date, 'Mon DD, YYYY'), 'course/' || c.id,
    'due:' || e.id || ':' || case when e.due_date >= current_date then 'before' else ((current_date - e.due_date) / greatest((o.settings->>'overdue_every_days')::int,1))::text end
  from ac_enrollments e join ac_courses c on c.id = e.course_id join ac_orgs o on o.id = e.org_id
  where e.status <> 'completed' and e.due_date is not null
    and e.due_date <= current_date + coalesce((o.settings->>'reminder_days_before')::int, 7)
    and (e.due_date >= current_date
      or ((current_date - e.due_date) / greatest(coalesce((o.settings->>'overdue_every_days')::int,3),1)) < coalesce((o.settings->>'overdue_max')::int, 3))
  on conflict (dedupe_key) do nothing;

  -- Certificaciones que vencen en 30 días
  insert into ac_notifications (org_id, employee_id, kind, title, body, link, dedupe_key)
  select org_id, employee_id, 'cert_expiring', 'Certificate expiring: ' || title, 'Expires ' || to_char(expires_at, 'Mon DD, YYYY'),
    'certificates', 'certexp:' || id
  from ac_certificates where revoked_at is null and expires_at between now() and now() + interval '30 days'
  on conflict (dedupe_key) do nothing;

  -- Prueba gratis o período vencido → solo lectura (los datos NO se borran)
  update ac_orgs set status = 'restricted'
  where (status = 'trialing' and trial_ends_at < now())
     or (status in ('active','past_due') and period_end is not null and period_end + interval '7 days' < now());
end $$;
revoke all on function ac_run_jobs() from public, anon, authenticated;

-- =====================================================================
-- Archivos (videos, PDFs, imágenes): bucket privado, carpeta por empresa
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('academy', 'academy', false, 524288000)
on conflict (id) do nothing;

create policy ac_files_read on storage.objects for select to authenticated using (
  bucket_id = 'academy' and (storage.foldername(name))[1]::uuid in (select ac_my_orgs()));
create policy ac_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'academy' and ac_is_admin((storage.foldername(name))[1]::uuid) and ac_writable((storage.foldername(name))[1]::uuid));
create policy ac_files_update on storage.objects for update to authenticated using (
  bucket_id = 'academy' and ac_is_admin((storage.foldername(name))[1]::uuid));
create policy ac_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'academy' and ac_is_admin((storage.foldername(name))[1]::uuid));

-- =====================================================================
-- Planes iniciales (precios de referencia; se cambian desde el Super Admin)
-- =====================================================================
insert into ac_plans (id, name, max_employees, max_courses, max_departments, features, price_monthly, price_yearly, price_extra_employee, trial_days, position) values
  ('starter', 'Starter', 10, null, 3, '{"career":"basic","analytics":"basic"}', 99, 990, 8, 14, 1),
  ('growth', 'Growth', 30, null, null, '{"career":"full","analytics":"intermediate"}', 249, 2490, 6, 14, 2),
  ('professional', 'Professional', 75, null, null, '{"career":"full","analytics":"advanced"}', 499, 4990, 5, 14, 3)
on conflict (id) do nothing;

-- La cuenta principal de Moya & Company es Super Admin de la plataforma
insert into ac_platform_admins (user_id)
select user_id from admins where principal and user_id is not null
on conflict do nothing;
