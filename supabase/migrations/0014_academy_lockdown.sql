-- 0014 · Academy: las funciones internas no se pueden llamar desde la API
revoke all on function ac_log(uuid,text,uuid,jsonb) from public, anon, authenticated;
revoke all on function ac_notify(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function ac_evaluate(uuid) from public, anon, authenticated;
revoke all on function ac_enrollment_for(uuid) from public, anon, authenticated;
revoke all on function ac_platform_set_org(uuid,text,text,text,int,timestamptz) from public, anon;
revoke all on function ac_invite(uuid,text,text,text,uuid,uuid) from public, anon;
revoke all on function ac_assign(uuid,uuid,text,uuid[],date) from public, anon;
revoke all on function ac_mark_viewed(uuid) from public, anon;
revoke all on function ac_submit_quiz(uuid,jsonb) from public, anon;
revoke all on function ac_touch(uuid) from public, anon;
revoke all on function ac_reset_attempts(uuid,uuid) from public, anon;
revoke all on function ac_accept_invite(uuid) from public, anon;
