-- =====================================================================
-- M.O.Y.A. Academy — esquema de referencia (PostgreSQL 15+)
-- Multi-tenant: cada registro de negocio lleva organization_id y está
-- protegido con Row Level Security (RLS). No basta con ocultar datos
-- en el frontend: la base de datos misma impide leer otra organización.
--
-- Cómo se identifica al usuario:
--   El backend abre cada transacción con
--     select set_config('app.user_id', '<uuid del usuario>', true);
--   y se conecta con el rol `app_user` (sin BYPASSRLS).
--   Si se usa Supabase, reemplazar app.uid() por auth.uid().
--
-- Capas: 1 SaaS Platform · 2 Organization · 3 Learning Engine ·
--        4 Development · 5 Data & Intelligence
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

create schema if not exists app;      -- funciones de seguridad
create schema if not exists private;  -- datos que nunca expone la API

create or replace function app.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type org_status        as enum ('active', 'trialing', 'past_due', 'restricted', 'canceled');
create type sub_status        as enum ('trialing', 'active', 'past_due', 'canceled', 'expired');
create type billing_interval  as enum ('month', 'year');
create type employee_status   as enum ('invited', 'active', 'inactive');
create type course_status     as enum ('draft', 'published', 'archived');
create type lesson_kind       as enum ('video', 'text', 'document', 'assessment');
create type progress_state    as enum ('viewed', 'passed');      -- contenido consumido ≠ conocimiento evaluado
create type enrollment_status as enum ('assigned', 'in_progress', 'completed', 'overdue');
create type requirement_kind  as enum ('course', 'certification', 'skill');

-- =====================================================================
-- LAYER 1 — SaaS Platform
-- =====================================================================

-- Planes: precios, límites y funciones editables sin tocar código
create table plans (
  id              text primary key,                -- 'starter', 'growth', 'professional'
  name            text not null,
  max_employees   int  not null,
  max_courses     int,                              -- null = sin límite
  max_departments int,
  storage_gb      int  not null default 10,
  features        jsonb not null default '{}',      -- {"career_blueprint":"basic","analytics":"basic"}
  price_monthly   numeric(10,2) not null,
  price_yearly    numeric(10,2) not null,
  price_extra_employee numeric(10,2) not null default 0,
  trial_days      int  not null default 14,
  is_public       boolean not null default true,
  updated_at      timestamptz not null default now()
);

create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        citext unique not null,
  industry    text,
  country     text,
  language    text not null default 'en',
  logo_key    text,
  status      org_status not null default 'trialing',
  settings    jsonb not null default '{}',           -- recordatorios, branding básico, etc.
  created_at  timestamptz not null default now()
);

create table subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references organizations(id) on delete cascade,
  plan_id              text not null references plans(id),
  status               sub_status not null default 'trialing',
  interval             billing_interval not null default 'month',
  extra_employees      int not null default 0,
  trial_ends_at        timestamptz,
  current_period_end   timestamptz,
  cancel_at_period_end boolean not null default false,
  provider_customer_id text,                          -- Stripe customer
  provider_sub_id      text unique,                   -- Stripe subscription
  created_at           timestamptz not null default now()
);
create unique index one_live_subscription on subscriptions(organization_id)
  where status in ('trialing', 'active', 'past_due');

-- =====================================================================
-- LAYER 2 — Organization Management
-- =====================================================================

create table users (
  id                uuid primary key default gen_random_uuid(),
  email             citext unique not null,
  full_name         text,
  avatar_key        text,
  is_platform_admin boolean not null default false,  -- equipo de Moya & Co.
  created_at        timestamptz not null default now(),
  last_seen_at      timestamptz
);

create table roles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  key             text not null,                      -- owner | admin | manager | employee
  name            text not null,
  permissions     text[] not null default '{}',       -- 'courses.manage', 'reports.view', ...
  unique (organization_id, key)
);

create table departments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  manager_employee_id uuid,                           -- FK agregada después de employees
  created_at      timestamptz not null default now(),
  unique (organization_id, name)
);

create table job_positions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  department_id   uuid references departments(id) on delete set null,
  title           text not null,
  level           int not null default 1,
  description     text,
  unique (organization_id, title)
);

-- Un usuario puede pertenecer a varias organizaciones (consultores, franquicias)
create table employees (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id         uuid references users(id) on delete set null,
  role_id         uuid not null references roles(id),
  department_id   uuid references departments(id) on delete set null,
  job_position_id uuid references job_positions(id) on delete set null,
  manager_id      uuid references employees(id) on delete set null,
  full_name       text not null,
  email           citext not null,
  status          employee_status not null default 'invited',
  hired_on        date,
  created_at      timestamptz not null default now(),
  unique (organization_id, email)
);
alter table departments add constraint departments_manager_fk
  foreign key (manager_employee_id) references employees(id) on delete set null;

-- Cambiar de departamento o posición NO borra historial: el aprendizaje
-- cuelga del empleado, y aquí queda cada etapa.
create table employee_history (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  department_id   uuid references departments(id) on delete set null,
  job_position_id uuid references job_positions(id) on delete set null,
  valid_from      date not null default current_date,
  valid_to        date,
  changed_by      uuid references users(id)
);

create table invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  email           citext not null,
  token_hash      text not null unique,               -- se guarda el hash, nunca el token
  expires_at      timestamptz not null default now() + interval '7 days',
  accepted_at     timestamptz,
  sent_at         timestamptz
);

-- =====================================================================
-- LAYER 3 — Learning Engine
-- =====================================================================

create table course_categories (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  unique (organization_id, name)
);

create table courses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete cascade,
  category_id      uuid references course_categories(id) on delete set null,
  title            text not null,
  description      text,
  cover_key        text,
  status           course_status not null default 'draft',
  issues_certificate boolean not null default true,
  certificate_valid_months int,                       -- null = no vence
  created_by       uuid references users(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table course_modules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  course_id       uuid not null references courses(id) on delete cascade,
  title           text not null,
  position        int not null,
  unique (course_id, position) deferrable initially deferred
);

create table lessons (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  module_id       uuid not null references course_modules(id) on delete cascade,
  title           text not null,
  kind            lesson_kind not null,
  body            text,                                -- lecciones de texto
  is_required     boolean not null default true,
  position        int not null,
  unique (module_id, position) deferrable initially deferred
);

create table lesson_assets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  lesson_id       uuid not null references lessons(id) on delete cascade,
  storage_key     text not null,                       -- org/{organization_id}/... (URL firmada al servir)
  video_provider_id text,                              -- Mux / Cloudflare Stream
  mime_type       text not null,
  size_bytes      bigint,
  duration_sec    int
);

-- Una evaluación pertenece a una lección (quiz de módulo) o al curso (final)
create table assessments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  lesson_id       uuid unique references lessons(id) on delete cascade,
  course_id       uuid references courses(id) on delete cascade,
  title           text not null,
  passing_score   int not null default 80 check (passing_score between 0 and 100),
  max_attempts    int,                                 -- null = ilimitado
  is_final        boolean not null default false,
  check (lesson_id is not null or course_id is not null)
);

create table questions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  assessment_id   uuid not null references assessments(id) on delete cascade,
  prompt          text not null,
  kind            text not null default 'single',      -- single | multiple | true_false
  points          int not null default 1,
  position        int not null
);

-- Las opciones son visibles para el empleado; cuál es correcta NO.
create table answer_options (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  question_id     uuid not null references questions(id) on delete cascade,
  label           text not null,
  position        int not null
);
create table private.answer_keys (
  option_id       uuid primary key references answer_options(id) on delete cascade,
  is_correct      boolean not null default false
);

create table enrollments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  course_id       uuid not null references courses(id) on delete cascade,
  assigned_by     uuid references users(id),
  source          text not null default 'manual',      -- manual | onboarding | position | department
  due_date        date,
  status          enrollment_status not null default 'assigned',
  last_lesson_id  uuid references lessons(id) on delete set null,   -- “continuar donde quedé”
  started_at      timestamptz,
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  unique (employee_id, course_id)
);

create table lesson_progress (
  organization_id uuid not null references organizations(id) on delete cascade,
  enrollment_id   uuid not null references enrollments(id) on delete cascade,
  lesson_id       uuid not null references lessons(id) on delete cascade,
  state           progress_state not null,
  last_position   int not null default 0,              -- segundo del video / página del PDF
  completed_at    timestamptz not null default now(),
  primary key (enrollment_id, lesson_id)
);

create table assessment_attempts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  assessment_id   uuid not null references assessments(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  answers         jsonb not null,                      -- {question_id: [option_id]}
  score           int not null,
  passed          boolean not null,
  submitted_at    timestamptz not null default now()
);

create table certificates (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  course_id       uuid references courses(id) on delete set null,
  title           text not null,
  number          text unique not null,                -- MOYA-XXXX-XXXXXX
  issued_at       timestamptz not null default now(),
  expires_at      timestamptz,
  renewed_from    uuid references certificates(id),
  revoked_at      timestamptz
);

-- Programas por posición: cursos que se asignan solos al contratar o ascender
create table position_programs (
  organization_id uuid not null references organizations(id) on delete cascade,
  job_position_id uuid not null references job_positions(id) on delete cascade,
  course_id       uuid not null references courses(id) on delete cascade,
  is_required     boolean not null default true,
  due_days        int default 30,
  primary key (job_position_id, course_id)
);

-- =====================================================================
-- LAYER 4 — Development Engine (Career Blueprint)
-- =====================================================================

create table skills (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  description     text,
  unique (organization_id, name)
);

create table employee_skills (
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  skill_id        uuid not null references skills(id) on delete cascade,
  validated_by    uuid references users(id),
  validated_at    timestamptz not null default now(),
  primary key (employee_id, skill_id)
);

create table career_paths (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  department_id   uuid references departments(id) on delete set null,
  name            text not null
);

create table career_levels (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  career_path_id  uuid not null references career_paths(id) on delete cascade,
  job_position_id uuid references job_positions(id) on delete set null,
  rank            int not null,
  title           text not null,
  unique (career_path_id, rank)
);

create table career_requirements (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  career_level_id uuid not null references career_levels(id) on delete cascade,
  kind            requirement_kind not null,
  course_id       uuid references courses(id) on delete cascade,   -- kind = course o certification
  skill_id        uuid references skills(id) on delete cascade,    -- kind = skill
  check ((kind in ('course','certification') and course_id is not null) or (kind = 'skill' and skill_id is not null))
);

create table employee_goals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  title           text not null,
  target_date     date,
  done_at         timestamptz
);

-- =====================================================================
-- LAYER 5 — Data & Intelligence
-- =====================================================================

create table notifications (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id     uuid references employees(id) on delete cascade,
  kind            text not null,       -- invitation | assignment | due_soon | overdue | cert_expiring | career_eligible | sub_expired
  channel         text not null default 'email',
  payload         jsonb not null default '{}',
  send_at         timestamptz not null default now(),
  sent_at         timestamptz,
  read_at         timestamptz,
  dedupe_key      text unique                -- evita recordatorios repetidos
);

create table audit_logs (
  id              bigint generated always as identity primary key,
  organization_id uuid references organizations(id) on delete set null,
  actor_id        uuid references users(id) on delete set null,
  action          text not null,             -- 'employee.invite', 'course.publish', 'support.access' ...
  entity          text,
  entity_id       uuid,
  data            jsonb not null default '{}',
  ip              inet,
  created_at      timestamptz not null default now()
);

-- Acceso excepcional de soporte: autorizado por la empresa, con límite de tiempo
create table support_access_grants (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  requested_by    uuid not null references users(id),
  approved_by     uuid references users(id),
  reason          text not null,
  expires_at      timestamptz,
  created_at      timestamptz not null default now()
);

-- Índices de uso frecuente (todas las consultas filtran por organización)
create index on employees (organization_id, status);
create index on employees (user_id);
create index on enrollments (organization_id, status, due_date);
create index on enrollments (employee_id);
create index on lesson_progress (organization_id);
create index on assessment_attempts (employee_id, assessment_id);
create index on certificates (organization_id, expires_at);
create index on notifications (send_at) where sent_at is null;
create index on audit_logs (organization_id, created_at desc);

-- =====================================================================
-- Funciones de seguridad (SECURITY DEFINER, sin RLS recursiva)
-- =====================================================================

-- Organizaciones donde el usuario actual es empleado activo
create or replace function app.my_org_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select organization_id from employees where user_id = app.uid() and status <> 'inactive'
$$;

-- Mi registro de empleado dentro de una organización
create or replace function app.my_employee_id(org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from employees where user_id = app.uid() and organization_id = org limit 1
$$;

-- ¿Tengo un permiso en esa organización? (owner y admin tienen todos)
create or replace function app.can(org uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from employees e join roles r on r.id = e.role_id
    where e.user_id = app.uid() and e.organization_id = org and e.status = 'active'
      and (r.key in ('owner','admin') or perm = any(r.permissions))
  )
$$;

-- ¿La organización puede escribir? (suscripción vencida = solo lectura, sin borrar datos)
create or replace function app.org_writable(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organizations where id = org and status in ('active','trialing'))
$$;

create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from users where id = app.uid()), false)
$$;

-- =====================================================================
-- Row Level Security
-- Regla general: leer si perteneces a la organización; escribir si tienes
-- el permiso y la organización está al día. El Super Admin NO lee datos
-- de empleados por RLS: usa vistas agregadas (ver más abajo).
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'subscriptions','roles','departments','job_positions','employees','employee_history','invitations',
    'course_categories','courses','course_modules','lessons','lesson_assets','assessments','questions',
    'answer_options','enrollments','lesson_progress','assessment_attempts','certificates','position_programs',
    'skills','employee_skills','career_paths','career_levels','career_requirements','employee_goals',
    'notifications','audit_logs','support_access_grants']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
  end loop;
end $$;
alter table organizations enable row level security;
alter table users enable row level security;
alter table plans enable row level security;

-- Planes: lectura pública; edición solo Moya & Co.
create policy plans_read  on plans for select using (is_public or app.is_platform_admin());
create policy plans_write on plans for all using (app.is_platform_admin()) with check (app.is_platform_admin());

-- Organizaciones: cada quien ve la suya
create policy org_read   on organizations for select using (id in (select app.my_org_ids()) or app.is_platform_admin());
create policy org_update on organizations for update using (app.can(id, 'settings.manage')) with check (app.can(id, 'settings.manage'));

-- Usuarios: mi propio perfil y compañeros de mis organizaciones
create policy users_read on users for select using (
  id = app.uid() or id in (select user_id from employees where organization_id in (select app.my_org_ids())));
create policy users_self on users for update using (id = app.uid())
  with check (id = app.uid() and is_platform_admin = (select is_platform_admin from users where id = app.uid()));

-- Tablas de configuración y contenido: lectura de la organización; escritura con permiso
do $$
declare r record;
begin
  for r in select * from (values
    ('roles','people.manage'), ('departments','people.manage'), ('job_positions','people.manage'),
    ('course_categories','courses.manage'), ('courses','courses.manage'), ('course_modules','courses.manage'),
    ('lessons','courses.manage'), ('lesson_assets','courses.manage'), ('assessments','courses.manage'),
    ('questions','courses.manage'), ('answer_options','courses.manage'), ('position_programs','courses.manage'),
    ('skills','career.manage'), ('career_paths','career.manage'), ('career_levels','career.manage'),
    ('career_requirements','career.manage')) as v(tbl, perm)
  loop
    execute format('create policy %1$s_read on %1$I for select using (organization_id in (select app.my_org_ids()))', r.tbl);
    execute format('create policy %1$s_write on %1$I for all using (app.can(organization_id, %2$L) and app.org_writable(organization_id)) with check (app.can(organization_id, %2$L) and app.org_writable(organization_id))', r.tbl, r.perm);
  end loop;
end $$;

-- Los empleados solo ven cursos publicados
drop policy courses_read on courses;
create policy courses_read on courses for select using (
  organization_id in (select app.my_org_ids()) and (status = 'published' or app.can(organization_id, 'courses.manage')));

-- Empleados: me veo yo; managers/admin ven a su organización
create policy employees_read on employees for select using (
  user_id = app.uid() or app.can(organization_id, 'people.view'));
create policy employees_write on employees for all
  using (app.can(organization_id, 'people.manage') and app.org_writable(organization_id))
  with check (app.can(organization_id, 'people.manage') and app.org_writable(organization_id));

create policy history_read on employee_history for select using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'people.view'));
create policy invitations_admin on invitations for all
  using (app.can(organization_id, 'people.manage')) with check (app.can(organization_id, 'people.manage'));
create policy subs_read on subscriptions for select using (app.can(organization_id, 'billing.view') or app.is_platform_admin());

-- Aprendizaje: lo mío, o lo de mi organización si puedo ver reportes
create policy enroll_read on enrollments for select using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'reports.view'));
create policy enroll_assign on enrollments for all
  using (app.can(organization_id, 'training.assign') and app.org_writable(organization_id))
  with check (app.can(organization_id, 'training.assign') and app.org_writable(organization_id));

create policy progress_read on lesson_progress for select using (
  enrollment_id in (select id from enrollments where employee_id = app.my_employee_id(lesson_progress.organization_id))
  or app.can(organization_id, 'reports.view'));
-- El empleado solo puede registrar 'viewed'. 'passed' lo escribe el servidor al calificar.
create policy progress_self_view on lesson_progress for insert with check (
  state = 'viewed'
  and enrollment_id in (select id from enrollments where employee_id = app.my_employee_id(lesson_progress.organization_id))
  and app.org_writable(organization_id));
create policy progress_self_pos on lesson_progress for update using (
  enrollment_id in (select id from enrollments where employee_id = app.my_employee_id(lesson_progress.organization_id)))
  with check (state = 'viewed');

create policy attempts_read on assessment_attempts for select using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'reports.view'));
create policy certs_read on certificates for select using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'reports.view'));
create policy eskills_read on employee_skills for select using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'reports.view'));
create policy eskills_write on employee_skills for all using (app.can(organization_id, 'career.manage')) with check (app.can(organization_id, 'career.manage'));
create policy goals_rw on employee_goals for all using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'career.manage'))
  with check (employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'career.manage'));
create policy notif_read on notifications for select using (
  employee_id = app.my_employee_id(organization_id) or app.can(organization_id, 'settings.manage'));
create policy audit_read on audit_logs for select using (app.can(organization_id, 'audit.view'));
create policy support_rw on support_access_grants for all using (app.can(organization_id, 'settings.manage')) with check (app.can(organization_id, 'settings.manage'));
-- assessment_attempts, certificates y lesson_progress 'passed' no tienen política de escritura
-- para usuarios: solo las funciones del servidor (abajo) los crean.

-- =====================================================================
-- Funciones del servidor
-- =====================================================================

-- Califica una evaluación en el servidor (las respuestas correctas nunca llegan al navegador)
create or replace function app.submit_assessment(p_assessment uuid, p_answers jsonb)
returns table (score int, passed boolean, attempts_left int)
language plpgsql security definer set search_path = public, private as $$
declare
  a assessments%rowtype; emp uuid; used int; total int; got int; v_score int; v_passed boolean; enr uuid;
begin
  select * into a from assessments where id = p_assessment;
  if not found then raise exception 'assessment not found'; end if;
  emp := app.my_employee_id(a.organization_id);
  if emp is null then raise exception 'not allowed'; end if;
  if not app.org_writable(a.organization_id) then raise exception 'subscription inactive: read-only'; end if;

  select count(*) into used from assessment_attempts where assessment_id = a.id and employee_id = emp;
  if a.max_attempts is not null and used >= a.max_attempts then raise exception 'no attempts left'; end if;

  -- Una pregunta suma sus puntos si las opciones marcadas son exactamente las correctas
  select coalesce(sum(q.points), 0) into total from questions q where q.assessment_id = a.id;
  select coalesce(sum(q.points), 0) into got
  from questions q
  where q.assessment_id = a.id
    and (select coalesce(array_agg(o.id order by o.id), '{}') from answer_options o join private.answer_keys k on k.option_id = o.id
         where o.question_id = q.id and k.is_correct)
      = (select coalesce(array_agg(x::uuid order by x::uuid), '{}') from jsonb_array_elements_text(coalesce(p_answers -> q.id::text, '[]')) x);

  v_score  := case when total = 0 then 0 else round(got * 100.0 / total) end;
  v_passed := v_score >= a.passing_score;

  insert into assessment_attempts (organization_id, assessment_id, employee_id, answers, score, passed)
  values (a.organization_id, a.id, emp, p_answers, v_score, v_passed);

  if v_passed and a.lesson_id is not null then
    select e.id into enr from enrollments e
      join course_modules m on m.course_id = e.course_id
      join lessons l on l.module_id = m.id
      where l.id = a.lesson_id and e.employee_id = emp;
    if enr is not null then
      insert into lesson_progress (organization_id, enrollment_id, lesson_id, state)
      values (a.organization_id, enr, a.lesson_id, 'passed')
      on conflict (enrollment_id, lesson_id) do update set state = 'passed', completed_at = now();
      perform app.evaluate_enrollment(enr);
    end if;
  end if;

  return query select v_score, v_passed,
    case when a.max_attempts is null then null else a.max_attempts - used - 1 end;
end $$;

-- Marca el curso completado y emite el certificado cuando se cumplen TODOS los requisitos
create or replace function app.evaluate_enrollment(p_enrollment uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare e enrollments%rowtype; c courses%rowtype; missing int; final_ok boolean;
begin
  select * into e from enrollments where id = p_enrollment;
  select * into c from courses where id = e.course_id;

  -- Lecciones obligatorias: contenido = 'viewed' basta; evaluaciones exigen 'passed'
  select count(*) into missing
  from lessons l join course_modules m on m.id = l.module_id
  left join lesson_progress p on p.lesson_id = l.id and p.enrollment_id = e.id
  where m.course_id = c.id and l.is_required
    and (p.lesson_id is null or (l.kind = 'assessment' and p.state <> 'passed'));

  -- Evaluación final del curso, si existe
  select coalesce(bool_and(exists (select 1 from assessment_attempts t where t.assessment_id = a.id and t.employee_id = e.employee_id and t.passed)), true)
    into final_ok from assessments a where a.course_id = c.id and a.is_final;

  if missing > 0 or not final_ok then return false; end if;

  update enrollments set status = 'completed', completed_at = coalesce(completed_at, now()) where id = e.id;

  if c.issues_certificate and not exists (
      select 1 from certificates where employee_id = e.employee_id and course_id = c.id and revoked_at is null
        and (expires_at is null or expires_at > now())) then
    insert into certificates (organization_id, employee_id, course_id, title, number, expires_at)
    values (e.organization_id, e.employee_id, c.id, c.title,
            'MOYA-' || upper(substr(replace(e.organization_id::text, '-', ''), 1, 4)) || '-' || upper(encode(gen_random_bytes(4), 'hex')),
            case when c.certificate_valid_months is null then null else now() + make_interval(months => c.certificate_valid_months) end);
  end if;
  return true;
end $$;

-- Progreso hacia el siguiente nivel = requisitos cumplidos / requisitos totales
-- (no es probabilidad de ascenso)
create or replace function app.career_progress(p_employee uuid, p_level uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where met) / count(*)) end::int
  from (
    select r.id,
      case r.kind
        when 'course' then exists (select 1 from enrollments e where e.employee_id = p_employee and e.course_id = r.course_id and e.status = 'completed')
        when 'certification' then exists (select 1 from certificates c where c.employee_id = p_employee and c.course_id = r.course_id and c.revoked_at is null and (c.expires_at is null or c.expires_at > now()))
        when 'skill' then exists (select 1 from employee_skills s where s.employee_id = p_employee and s.skill_id = r.skill_id)
      end as met
    from career_requirements r where r.career_level_id = p_level
  ) x
$$;

-- Verificación pública de certificados (solo datos mínimos)
create or replace function app.verify_certificate(p_number text)
returns table (holder text, title text, company text, issued_at timestamptz, expires_at timestamptz, valid boolean)
language sql stable security definer set search_path = public as $$
  select e.full_name, c.title, o.name, c.issued_at, c.expires_at,
         c.revoked_at is null and (c.expires_at is null or c.expires_at > now())
  from certificates c join employees e on e.id = c.employee_id join organizations o on o.id = c.organization_id
  where c.number = p_number
$$;

-- =====================================================================
-- Automatizaciones (triggers)
-- =====================================================================

-- Nueva empresa → espacio de trabajo con roles base y prueba gratis
create or replace function app.on_new_organization() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into roles (organization_id, key, name, permissions) values
    (new.id, 'owner',    'Owner',    '{}'),
    (new.id, 'admin',    'Administrator', '{}'),
    (new.id, 'manager',  'Manager',  '{people.view,reports.view,training.assign}'),
    (new.id, 'employee', 'Employee', '{}');
  insert into departments (organization_id, name) values (new.id, 'General');
  insert into subscriptions (organization_id, plan_id, status, trial_ends_at)
  select new.id, id, 'trialing', now() + make_interval(days => trial_days) from plans where id = 'starter';
  insert into audit_logs (organization_id, actor_id, action, entity, entity_id)
  values (new.id, app.uid(), 'organization.create', 'organizations', new.id);
  return new;
end $$;
create trigger trg_new_org after insert on organizations for each row execute function app.on_new_organization();

-- Nuevo empleado o cambio de posición → historial + programa de onboarding de su posición
create or replace function app.on_employee_position() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.department_id is not distinct from old.department_id
     and new.job_position_id is not distinct from old.job_position_id then
    return new;
  end if;
  update employee_history set valid_to = current_date where employee_id = new.id and valid_to is null;
  insert into employee_history (organization_id, employee_id, department_id, job_position_id, changed_by)
  values (new.organization_id, new.id, new.department_id, new.job_position_id, app.uid());

  if new.job_position_id is not null then
    insert into enrollments (organization_id, employee_id, course_id, source, due_date)
    select new.organization_id, new.id, pp.course_id, 'position', current_date + coalesce(pp.due_days, 30)
    from position_programs pp where pp.job_position_id = new.job_position_id and pp.is_required
    on conflict (employee_id, course_id) do nothing;     -- no se duplica ni se pierde el historial
  end if;
  return new;
end $$;
create trigger trg_employee_position after insert or update of department_id, job_position_id on employees
  for each row execute function app.on_employee_position();

-- Asignación de curso → notificación (aparece en su dashboard y por email)
create or replace function app.on_enrollment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (organization_id, employee_id, kind, payload, dedupe_key)
  values (new.organization_id, new.employee_id, 'assignment',
          jsonb_build_object('course_id', new.course_id, 'due_date', new.due_date),
          'assignment:' || new.id)
  on conflict (dedupe_key) do nothing;
  return new;
end $$;
create trigger trg_enrollment after insert on enrollments for each row execute function app.on_enrollment();

-- Auditoría de cambios sensibles
create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs (organization_id, actor_id, action, entity, entity_id, data)
  values (coalesce(new.organization_id, old.organization_id), app.uid(),
          lower(tg_table_name) || '.' || lower(tg_op), tg_table_name, coalesce(new.id, old.id),
          case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger trg_audit_employees after insert or update or delete on employees for each row execute function app.audit();
create trigger trg_audit_courses   after insert or update or delete on courses   for each row execute function app.audit();
create trigger trg_audit_certs     after insert or update or delete on certificates for each row execute function app.audit();
create trigger trg_audit_support   after insert or update on support_access_grants for each row execute function app.audit();

-- =====================================================================
-- Tareas programadas (ejecutar cada hora con pg_cron o un job del backend)
-- =====================================================================

create or replace function app.run_scheduled_jobs() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Cursos vencidos
  update enrollments set status = 'overdue'
  where status in ('assigned','in_progress') and due_date < current_date;

  -- Recordatorios de vencimiento (anticipación configurable por empresa; 1 por día como máximo)
  insert into notifications (organization_id, employee_id, kind, payload, dedupe_key)
  select e.organization_id, e.employee_id,
         case when e.due_date < current_date then 'overdue' else 'due_soon' end,
         jsonb_build_object('course_id', e.course_id, 'due_date', e.due_date),
         'due:' || e.id || ':' || current_date
  from enrollments e join organizations o on o.id = e.organization_id
  where e.status in ('assigned','in_progress','overdue')
    and e.due_date <= current_date + coalesce((o.settings->>'reminder_days_before')::int, 7)
    and (e.due_date >= current_date
         or (current_date - e.due_date) % coalesce((o.settings->>'overdue_every_days')::int, 3) = 0)
  on conflict (dedupe_key) do nothing;

  -- Certificaciones próximas a vencer (30 días)
  insert into notifications (organization_id, employee_id, kind, payload, dedupe_key)
  select organization_id, employee_id, 'cert_expiring', jsonb_build_object('certificate_id', id), 'cert_exp:' || id
  from certificates
  where revoked_at is null and expires_at between now() and now() + interval '30 days'
  on conflict (dedupe_key) do nothing;

  -- Suscripción vencida → organización en solo lectura (los datos NO se borran)
  update organizations o set status = 'restricted'
  where o.status in ('active','trialing','past_due')
    and not exists (select 1 from subscriptions s where s.organization_id = o.id
                    and (s.status = 'active' or (s.status = 'trialing' and s.trial_ends_at > now())
                         or (s.status = 'past_due' and s.current_period_end + interval '7 days' > now())));
end $$;

-- =====================================================================
-- Vistas para el Super Admin: métricas del negocio, sin datos privados
-- =====================================================================

create or replace view platform_company_metrics with (security_barrier) as
select o.id, o.name, o.industry, o.status, s.plan_id, s.status as subscription_status,
       (select count(*) from employees e where e.organization_id = o.id and e.status <> 'inactive') as employees,
       case when s.status = 'active' then
         case s.interval when 'month' then p.price_monthly else round(p.price_yearly / 12, 2) end
         + s.extra_employees * p.price_extra_employee
       else 0 end as mrr,
       o.created_at
from organizations o
left join subscriptions s on s.organization_id = o.id and s.status in ('trialing','active','past_due')
left join plans p on p.id = s.plan_id
where app.is_platform_admin();

-- =====================================================================
-- Datos iniciales: planes (editables después desde el portal Super Admin)
-- =====================================================================

insert into plans (id, name, max_employees, max_departments, storage_gb, features, price_monthly, price_yearly, price_extra_employee) values
  ('starter',      'Starter',      10, 3,    10,  '{"career_blueprint":"basic","analytics":"basic","certifications":true}',        99,  990, 8),
  ('growth',       'Growth',       30, null, 50,  '{"career_blueprint":"full","analytics":"intermediate","certifications":true}', 249, 2490, 6),
  ('professional', 'Professional', 75, null, 200, '{"career_blueprint":"full","analytics":"advanced","certifications":true}',     499, 4990, 5)
on conflict (id) do nothing;
-- Los precios son de referencia para planificación; se validan antes del lanzamiento.
