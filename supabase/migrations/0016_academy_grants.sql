-- Endurecer permisos: las funciones internas no se llaman sin sesión.
-- Quedan públicas solo ac_invitation_info y ac_verify_certificate.
revoke execute on function public.ac_career_progress(uuid, uuid), public.ac_career_status(uuid, uuid),
  public.ac_context(), public.ac_is_admin(uuid), public.ac_is_platform(), public.ac_is_staff(uuid),
  public.ac_me(uuid), public.ac_my_orgs(), public.ac_org_stats(uuid), public.ac_platform_overview(),
  public.ac_role(uuid), public.ac_writable(uuid)
  from public, anon;
-- Funciones de trigger: nunca se llaman por la API
revoke execute on function public.ac_check_limit(), public.ac_check_plan_limits(), public.ac_on_enrollment(), public.ac_on_position()
  from public, anon, authenticated;
