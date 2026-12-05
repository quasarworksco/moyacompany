-- 0015 · Academy: límites del plan aplicados por la base (departamentos, cursos, rutas de carrera)
create or replace function ac_check_plan_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare p ac_plans%rowtype; n int;
begin
  select pl.* into p from ac_orgs o join ac_plans pl on pl.id = o.plan_id where o.id = new.org_id;
  if tg_table_name = 'ac_departments' and p.max_departments is not null then
    select count(*) into n from ac_departments where org_id = new.org_id;
    if n >= p.max_departments then raise exception 'PLAN_LIMIT: your plan allows % departments.', p.max_departments; end if;
  elsif tg_table_name = 'ac_courses' and p.max_courses is not null then
    select count(*) into n from ac_courses where org_id = new.org_id and status <> 'archived';
    if n >= p.max_courses then raise exception 'PLAN_LIMIT: your plan allows % courses.', p.max_courses; end if;
  elsif tg_table_name = 'ac_career_paths' and coalesce(p.features->>'career','full') = 'basic' then
    select count(*) into n from ac_career_paths where org_id = new.org_id;
    if n >= 1 then raise exception 'PLAN_LIMIT: your plan includes 1 career path. Upgrade for more.'; end if;
  end if;
  return new;
end $$;
create trigger ac_departments_limit before insert on ac_departments for each row execute function ac_check_plan_limits();
create trigger ac_courses_limit before insert on ac_courses for each row execute function ac_check_plan_limits();
create trigger ac_career_paths_limit before insert on ac_career_paths for each row execute function ac_check_plan_limits();
