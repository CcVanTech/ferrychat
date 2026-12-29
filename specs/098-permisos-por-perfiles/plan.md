# Plan 098 — Permisos por perfiles

[Spec](spec.md) · [modelo de datos](data-model.md) · [tareas](tasks.md) · [ADR 0005](../../docs/adr/0005-autorizacion-por-perfiles.md). Los contratos viven en [docs/contratos/permisos](../../docs/contratos/permisos/contrato-v1.md); no se duplican en esta carpeta.

## Enfoque

Stack actual, sin dependencias nuevas.

| Pieza | Ubicación prevista |
|---|---|
| Puerto de identidad y adaptador | `src/lib/auth/` |
| Catálogo, perfiles, evaluador y puerto puros | `src/lib/permisos/` |
| Organización (único límite) y sesión | `src/server/auth/organizacion-instancia.ts`, `sesion.ts` |
| Diagnóstico previo (solo lectura) | `src/server/permisos/diagnostico.ts` |
| Carga del sujeto, gestión, auditoría | `src/server/permisos/` — la tanda 3A añade `migracion.ts`, `gestion.ts`, `auditoria.ts`, `acceso.ts`, `transaccion.ts`, `entradas.ts`, `errores.ts`, `http.ts` y `efectivos.ts` (cargador 2.1.5 preparatorio: por petición, sin caché, contexto validado con Zod, `scoped()`, evaluador único, módulos y recorte de credencial); reciben la organización como argumento |
| Rutas y pantalla de equipo | `src/app/api/settings/team/permisos/**` y `src/components/settings/team-permisos-client.tsx` (solo Propietario; no cambian accesos activos) |
| Scripts dedicados | `scripts/permisos-migrar.ts` (diagnóstico por defecto, `--aplicar` explícito) y `scripts/test-permisos-postgres.mjs` (Postgres 16 temporal) |
| Guarda de rutas | `src/lib/api.ts` (junto a `withAuth`) |
| Credenciales | `src/server/api-v1/`, `src/server/oauth/`, `src/server/mcp/` |
| Tiempo real | `src/app/api/events/route.ts` delega en `src/server/` |
| UI | `src/components/settings/` (`team-permisos-client.tsx` y `aviso-permisos-preparatorio.tsx` con aviso persistente), páginas y `src/lib/nav.ts` |

`canConfigure` y las comparaciones de rol se sustituyen por permisos; `ApiSession` deja de degradar el rol y lleva el conjunto efectivo.

Orden: primero piezas puras sin cambio de comportamiento; después cerrar rutas paralelas, datos y migración; luego exigir permisos por superficie. **No se publica ninguna versión intermedia** con perfiles asignables que alguna superficie ignore.

## Constitution Check (antes del diseño y revisado tras él)

| Principio | Evaluación |
|---|---|
| I Seguridad | Cumple en diseño: denegación por defecto, sin secretos ni PII en auditoría; corrige H2–H4 |
| II Soberanía | Cumple: Better Auth y Postgres propios, sin dependencias nuevas |
| III Multi-tenancy | Tablas nuevas con `organization_id` NOT NULL y `scoped()` |
| IV Idempotencia | Migración, alta y cambios re-ejecutables |
| V y IX Verificación | Pruebas y E2E en `tasks.md`; nada verificado aún |
| VI Specs primero | Ciclo completo, antes del código |
| VII Trazabilidad | Marcas [A]/[P] y D-1–D-9 |
| VIII Foco | Control del equipo que opera las conversaciones |

Sin violaciones que registrar en Complexity Tracking.

## Verificación

`pnpm typecheck && pnpm lint && pnpm test && pnpm build`, banderas apagadas y encendidas; Postgres aislado para esquema, concurrencia y migración; E2E con mocks (nuevo guion de permisos, además de roles y sesión); instalación limpia, actualización y ensayo de reversión.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Ruta sin guarda | Prueba que enumera todas las rutas |
| Bloquear al propietario | Protección por rol base, transacción y recuperación documentada |
| Coste por evento SSE | Caché en proceso invalidada con el cambio; medir |
| Migración mayor que la prevista si hay consumidores de `/organization/*` | D-9 antes de 2.1.3 |
| Contradice «actualizar sin pasos manuales» en casos ambiguos | Solo afecta a datos ambiguos; decidir D-4/D-5 y si exige versión mayor |
| Reversión amplía accesos | [Procedimiento](../../docs/contratos/permisos/compatibilidad.md#4-reversión) |

## Tanda 5 — cableado

1. Separar compatibilidad previa de aplicación por organización y resolver la
   identidad vigente sin elegir una organización por orden. Sin cambios de esquema.
2. Clasificar métodos de sesión, v1, vistas y eventos; validar banderas antes
   del permiso, y proyectar respuestas de logística en su propia frontera HTTP.
3. Aplicar el mismo cargador al techo de llaves/OAuth, catálogo MCP y SSE.
4. Cubrir clasificaciones, denegaciones y revocación con datos sintéticos;
   no publicar ni activar una política incompleta. D-4/D-5/D-10 siguen abiertas.
