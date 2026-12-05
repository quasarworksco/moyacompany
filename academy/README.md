# M.O.Y.A. Academy

Plataforma SaaS de capacitación y desarrollo de empleados de **Moya & Co., LLC**.
Se publica en **moyacompany.com/academy**. Es un producto independiente de DGP Academy
(academy.dgpglobalgroup.com), que queda solo como plataforma educativa para personas
(cursos, libros y certificados de estudiante). Ambas marcas siguen en alianza.

> Estado: **Fase 2 — arquitectura, alcance y prototipo.** Todavía no hay plataforma en producción.
> Las páginas tienen `noindex` y no están enlazadas desde el sitio principal.

## Qué hay aquí

```
academy/
  index.html            Documento de arquitectura y alcance (Fase 2): separación DGP / Moya,
                        5 capas, 7 módulos, 3 portales, motor de entrenamiento, Career Blueprint,
                        stack, multi-tenant, ERD, automatizaciones, checklist del MVP (interactiva),
                        criterios de aceptación, roadmap, planes y el brief para el programador.
  prototype/index.html  Prototipo navegable con datos de ejemplo de los tres portales:
                        A · Super Admin (empresas, MRR, planes, soporte y auditoría)
                        B · Business Admin (dashboard, empleados, Course Builder, asignaciones,
                            certificaciones, Career Blueprint, reportes)
                        C · Employee (My Dashboard, reproductor de cursos con quiz calificado,
                            certificado automático, ruta de carrera)
                        ?portal=super|admin|employee abre un portal; ?reset borra el progreso demo.
  database/schema.sql   Esquema PostgreSQL de referencia: 30+ tablas con organization_id,
                        Row Level Security, calificación en el servidor, emisión automática de
                        certificados, progreso de carrera, automatizaciones y planes editables.
  database/tests.sql    Pruebas de los escenarios de aceptación 7, 8, 10 y 11 sobre la base real.
  assets/               Estilos, fuentes y logotipo (no depende de archivos del sitio principal).
```

## Base de datos

Probado en PostgreSQL 16:

```bash
createdb moya
psql -d moya -f database/schema.sql
psql -d moya -f database/tests.sql
```

Resultado verificado:

| Escenario | Resultado |
|---|---|
| Empresa B intenta leer o escribir datos de la empresa A | 0 filas / bloqueado por RLS |
| Empleado intenta marcarse una evaluación como aprobada | Bloqueado (solo el servidor escribe `passed`) |
| Empleado intenta leer las respuestas correctas | Bloqueado (`private.answer_keys`) |
| Examen reprobado | Sin certificado |
| Examen aprobado y requisitos completos | Curso completado y certificado emitido con número único y vencimiento |
| Super Admin | Ve métricas por empresa (empleados, plan, MRR), 0 registros de empleados |
| Suscripción vencida | Empresa en solo lectura, datos intactos |

El backend debe conectarse con un rol sin `BYPASSRLS` y fijar el usuario por transacción:
`select set_config('app.user_id', '<uuid>', true)`. Con Supabase, `app.uid()` se reemplaza por `auth.uid()`.

## Separación de DGP Academy

La sección "DGP Empresas" de academy.dgpglobalgroup.com sigue funcionando hasta que esta plataforma
esté en producción. Después: (1) migrar las empresas activas, (2) convertir la sección de empresas de DGP
en un enlace de referido a moyacompany.com/academy y (3) retirar las tablas de empresas de la base de DGP.

## Propiedad intelectual

Código, documentación, arquitectura de datos y producto de M.O.Y.A. Academy pertenecen a Moya & Co., LLC,
sujeto a los contratos correspondientes con el equipo de desarrollo.
