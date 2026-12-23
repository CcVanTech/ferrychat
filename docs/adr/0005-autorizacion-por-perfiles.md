# 0005 — Autorización por perfiles propia, con la identidad detrás de un puerto

- **Fecha:** 2026-12-23
- **Estado:** Propuesto
- **Decisores:** responsable del producto del #14 (pendiente de aceptar)

## Contexto

La autorización actual son tres roles y comparaciones repartidas por rutas, con huecos ([hallazgos H1–H9](../contratos/permisos/contrato-v1.md#1-situación-actual-lectura-estática-del-código-en-350dd72-sin-pruebas-en-vivo)). Hacen falta perfiles personalizados, excepciones individuales, límites superiores y auditoría, válidos igual para sesión, API v1, MCP, OAuth y SSE. La constitución exige núcleo self-hosted y aislamiento por organización.

## Decisión

1. Better Auth sigue como fuente de identidad, sesión y membresía, detrás de un puerto neutral. El dominio no importa su SDK.
2. La autorización es de FerryChat: catálogo de permisos en código y un evaluador puro y único; perfiles, asignaciones, excepciones y auditoría en Postgres.
3. `member.role` se conserva como rol base (`owner`, `admin`, `member`); la propiedad se protege con él.
4. Las rutas HTTP del plugin de organización se cierran para que no exista una segunda vía de gestión.
5. Denegación por defecto; el permiso se comprueba en cada petición.

El comportamiento está en el [contrato](../contratos/permisos/contrato-v1.md) y no se repite aquí.

## Una instalación, un negocio; evolución futura

No se activa ni se construye multi-tenant. Solo se evita cerrarle el paso: la organización sale de [`organizacion-instancia.ts`](../../src/server/auth/organizacion-instancia.ts), llega explícita al motor y a los repositorios, y los datos de permisos llevan `organization_id` con FK compuestas y auditoría por organización.

**Sustituible:** esa implementación (y el adaptador de identidad). El evaluador, el catálogo y las tablas de permisos no cambiarían.

**Pendiente si algún día se decide, y que ese límite no resuelve solo:**

| Pieza | Hoy asume un negocio |
|---|---|
| Bot | Una `BOT_API_KEY` global; `resolveInstanceOrg` cachea la organización en el proceso |
| Sesiones | La organización sale de las membresías, sin elegir ni fijar contexto por sesión |
| SSE | El bus ya separa por organización, pero la conexión la fija al abrir y no la revalida (2.1.7) |
| OAuth y llaves | Un emisor por `APP_BASE_URL`; se comparan con la organización de la instancia |
| Despliegue | Registro cerrado tras la primera organización, banderas y varias credenciales por entorno |
| Datos anteriores | Nombres o claves únicas globales fuera de permisos sin auditar para este fin |

## Alternativas consideradas

- **Roles y control de acceso del plugin `organization`** — ata el catálogo y la evaluación al SDK, no resuelve por sí solo excepciones por persona, credenciales recortadas ni banderas, y mantiene sus rutas como superficie.
- **Ampliar `canConfigure` con más roles** — no permite personalizados ni excepciones y conserva las comprobaciones dispersas.
- **Motor externo de políticas** — dependencia nueva del núcleo, contra el principio II.
- **Proveedor de identidad propio ahora** — riesgo y alcance sin necesidad; el puerto lo deja posible.
- **Permisos copiados en la sesión o el token** — retrasa la revocación.

## Consecuencias

- Una sola regla para todas las superficies y sustitución de identidad probada con un doble.
- Cuesta tocar casi todas las rutas y leer permisos en cada petición y evento.
- Los miembros actuales pierden capacidades sensibles al actualizar.
- Volver a una versión anterior amplía accesos: ver [reversión](../contratos/permisos/compatibilidad.md#4-reversión).
- Las tablas de identidad siguen siendo las de Better Auth: el puerto no elimina una futura migración de datos.
- Vigilar que toda ruta nueva declare permiso o exención.
