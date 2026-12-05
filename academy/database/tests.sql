-- Pruebas de aceptación de la base de datos (escenarios 7, 8, 10 y 11 del MVP).
-- Ejecutar sobre una base vacía después de schema.sql, como superusuario:
--   psql -d moya -f schema.sql && psql -d moya -f tests.sql
-- Cada bloque imprime OK o FALLO.

\set ON_ERROR_STOP 1
create role app_user nologin;
grant usage on schema public, app to app_user;
grant all on all tables in schema public to app_user;
grant execute on all functions in schema app to app_user;
-- setup como superusuario
insert into users (id,email,full_name) values
 ('00000000-0000-0000-0000-0000000000a1','owner@a.com','Owner A'),
 ('00000000-0000-0000-0000-0000000000a2','emp@a.com','Emp A'),
 ('00000000-0000-0000-0000-0000000000b1','owner@b.com','Owner B'),
 ('00000000-0000-0000-0000-0000000000f1','staff@moya.com','Moya Staff');
update users set is_platform_admin=true where email='staff@moya.com';
insert into organizations (id,name,slug,status) values ('10000000-0000-0000-0000-00000000000a','Company A','a','active'),('10000000-0000-0000-0000-00000000000b','Company B','b','active');
insert into employees (organization_id,user_id,role_id,full_name,email,status)
 select o, u, (select id from roles where organization_id=o and key=k), n, e, 'active' from (values
 ('10000000-0000-0000-0000-00000000000a'::uuid,'00000000-0000-0000-0000-0000000000a1'::uuid,'owner','Owner A','owner@a.com'),
 ('10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a2','employee','Emp A','emp@a.com'),
 ('10000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000b1','owner','Owner B','owner@b.com')) v(o,u,k,n,e);
select 'subscriptions created', count(*) from subscriptions;

set role app_user;
-- Owner A crea curso con módulo, lección de video y quiz
select set_config('app.user_id','00000000-0000-0000-0000-0000000000a1',false);
insert into courses (id,organization_id,title,status,certificate_valid_months) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','Customer Service','published',12);
insert into course_modules (id,organization_id,course_id,title,position) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001','M1',1);
insert into lessons (id,organization_id,module_id,title,kind,position) values
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001','Values','video',1),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001','Quiz','assessment',2);
insert into assessments (id,organization_id,lesson_id,title,passing_score,max_attempts) values ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000002','Quiz',80,3);
insert into questions (id,organization_id,assessment_id,prompt,position) values ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-000000000001','Q1',1);
insert into answer_options (id,organization_id,question_id,label,position) values
 ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','60000000-0000-0000-0000-000000000001','right',1),
 ('70000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-00000000000a','60000000-0000-0000-0000-000000000001','wrong',2);
insert into enrollments (id,organization_id,employee_id,course_id) select '80000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a',id,'20000000-0000-0000-0000-000000000001' from employees where email='emp@a.com';
reset role;
insert into private.answer_keys values ('70000000-0000-0000-0000-000000000001',true),('70000000-0000-0000-0000-000000000002',false);
set role app_user;

-- ESCENARIO 10: Owner B no ve nada de A
select set_config('app.user_id','00000000-0000-0000-0000-0000000000b1',false);
select 'B ve cursos de A:' t, count(*) from courses where organization_id='10000000-0000-0000-0000-00000000000a';
select 'B ve empleados de A:' t, count(*) from employees where organization_id='10000000-0000-0000-0000-00000000000a';
do $$ begin
  insert into courses (organization_id,title) values ('10000000-0000-0000-0000-00000000000a','hack');
  raise notice 'FALLO: B pudo crear curso en A';
exception when insufficient_privilege or check_violation then raise notice 'OK: B no puede escribir en A (%)', sqlerrm; end $$;

-- Empleado A: solo ve lo suyo, no puede autoaprobar
select set_config('app.user_id','00000000-0000-0000-0000-0000000000a2',false);
select 'Emp A ve empleados:' t, count(*) from employees;
do $$ begin
  insert into lesson_progress (organization_id,enrollment_id,lesson_id,state) values ('10000000-0000-0000-0000-00000000000a','80000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','passed');
  raise notice 'FALLO: empleado se autoaprobó';
exception when insufficient_privilege or check_violation then raise notice 'OK: empleado no puede marcar passed'; end $$;
do $$ begin perform * from private.answer_keys; raise notice 'FALLO: ve respuestas';
exception when insufficient_privilege then raise notice 'OK: respuestas correctas inaccesibles'; end $$;
insert into lesson_progress (organization_id,enrollment_id,lesson_id,state) values ('10000000-0000-0000-0000-00000000000a','80000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','viewed');
-- ESCENARIO 7: reprueba → sin certificado
select 'intento fallido' t, * from app.submit_assessment('50000000-0000-0000-0000-000000000001','{"60000000-0000-0000-0000-000000000001":["70000000-0000-0000-0000-000000000002"]}');
select 'certs tras reprobar' t, count(*) from certificates;
-- ESCENARIO 8: aprueba → certificado automático
select 'intento aprobado' t, * from app.submit_assessment('50000000-0000-0000-0000-000000000001','{"60000000-0000-0000-0000-000000000001":["70000000-0000-0000-0000-000000000001"]}');
select 'cert emitido' t, number, expires_at is not null as vence from certificates;
select 'enrollment' t, status from enrollments;
-- Super admin: métricas sí, datos de empleados no
select set_config('app.user_id','00000000-0000-0000-0000-0000000000f1',false);
select 'superadmin metricas' t, name, employees, plan_id from platform_company_metrics order by name;
select 'superadmin ve empleados:' t, count(*) from employees;
reset role;
-- ESCENARIO 11: suscripción vencida → solo lectura, datos intactos
update subscriptions set status='expired' where organization_id='10000000-0000-0000-0000-00000000000a';
select app.run_scheduled_jobs();
select 'estado A' t, status from organizations where slug='a';
set role app_user; select set_config('app.user_id','00000000-0000-0000-0000-0000000000a1',false);
select 'cursos A siguen' t, count(*) from courses;
do $$ begin insert into courses (organization_id,title) values ('10000000-0000-0000-0000-00000000000a','x'); raise notice 'FALLO: escribe vencida';
exception when insufficient_privilege or check_violation then raise notice 'OK: org vencida en solo lectura'; end $$;
reset role;
select 'audit rows' t, count(*) from audit_logs;
