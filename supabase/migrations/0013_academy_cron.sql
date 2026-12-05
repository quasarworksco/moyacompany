-- 0013 · Academy: tareas automáticas cada hora (vencimientos, recordatorios, fin de prueba)
create extension if not exists pg_cron;
select cron.schedule('academy-hourly', '17 * * * *', $$select public.ac_run_jobs()$$);
