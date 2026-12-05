# M.O.Y.A. Academy

Plataforma SaaS de capacitación y desarrollo de empleados de **Moya & Co., LLC**, en
**moyacompany.com/academy**. Es independiente de DGP Academy (academy.dgpglobalgroup.com),
que queda como plataforma educativa para personas. Ambas marcas siguen en alianza.

## Estructura

```
academy/
  index.html      Página del producto (EN/ES): beneficios, planes, registro.
  guia/           Guía del proyecto para Moya & Co. (enlaces, cómo empezar, planes, pendientes).
  app/            La plataforma (SPA sin build, módulos ES):
    core.js       Conexión Supabase, sesión, idioma, rutas, menú, diálogos.
    auth.js       Entrar, registrar empresa, recuperar contraseña, invitaciones, verificar certificado.
    admin.js      Portal de empresa: panel, empleados, departamentos y puestos, asignaciones,
                  certificaciones, Career Blueprint, reportes, ajustes y exportación.
    builder.js    Constructor de cursos: módulos, lecciones (video, texto, documento, evaluación).
    learn.js      Portal del empleado: mis cursos, reproductor, evaluaciones, certificados,
                  mi carrera, notificaciones.
    platform.js   Super Admin de Moya: empresas, suscripciones, planes y precios.
    i18n.js       Traducciones al español.
  assets/         Estilos, fuentes y logotipo.
```

## Backend (proyecto Supabase "Moya Company")

- `supabase/migrations/0012_academy.sql` … `0016_academy_grants.sql`: tablas `ac_*` con
  `org_id`, RLS por empresa, calificación en el servidor, certificados automáticos,
  límites de plan, tareas programadas (pg_cron cada hora: vencimientos, recordatorios,
  certificados por vencer, prueba/período vencido → solo lectura).
- `supabase/functions/academy`: registro de empresa e invitación de empleados nuevos.
- Archivos en el bucket privado `academy`, carpeta por empresa, con enlaces firmados.
- Super Admin: la cuenta principal de Moya (tabla `ac_platform_admins`).

## Pendiente conocido

- Las invitaciones se envían copiando el enlace (correo/WhatsApp desde el dispositivo);
  no hay proveedor de correo transaccional configurado.
- Los pagos no están conectados a Stripe: el Super Admin activa el plan y la fecha de fin
  del período desde **Companies → Subscription**.
