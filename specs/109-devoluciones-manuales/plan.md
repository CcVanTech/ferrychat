# Plan 109 — Devoluciones manuales

[Spec](spec.md) · [modelo de datos](data-model.md) · [tareas](tasks.md) · [contrato técnico](contracts/devoluciones.md) · [contrato funcional](../../docs/contratos/devoluciones/contrato-v1.md). El contrato funcional aprobado manda; aquí se ordena la implementación.

## Enfoque

Stack actual, sin dependencias nuevas. Dos etapas deliberadamente separadas para no chocar con la coordinación de migraciones (equipo A es el único que toca `src/lib/db/schema.ts` y `drizzle/` en esta tanda).

| Pieza | Ubicación | Etapa | Estado |
|---|---|---|---|
| Motor puro: estados, topes, idempotencia, anulación, guarda de abono, fecha, schemas, permisos provisionales | `src/lib/devoluciones.ts` | 1 | Hecha en local, sin commit |
| Pruebas unitarias del motor y regresiones 50−20=30, reintento, 31 rechazado, anulación/recálculo | `tests/unit/devoluciones.test.ts` | 1 | Hecha (17 pruebas, 1 worker, verde) |
| Contrato funcional y ficha de rama | `docs/contratos/devoluciones/contrato-v1.md`, `docs/contratos/issue-14/ramas/devoluciones.md` | 1 | Actualizados |
| Spec, plan, tasks, data-model, contrato técnico | `specs/109-devoluciones-manuales/` | 1 | Creados |
| Tabla `order_refund`, enums `order_change_event.kind`, prefijo de id | `src/lib/db/schema.ts`, `src/lib/db/ids.ts`, migración generada en `drizzle/` | 2 | Pendiente (coordinación equipo A) |
| Servicio de alta/anulación y guarda en `anularAbono` | `src/server/orders/devoluciones.ts` (nuevo) y `src/server/orders/pagos.ts` | 2 | Pendiente |
| Lectura/DTO en detalle y lista | `src/server/orders/detalle.ts`, `listado.ts`, tipos de pedido | 2 | Pendiente |
| Rutas internas | `src/app/api/orders/[id]/refunds/route.ts`, `.../[id]/refunds/[refundId]/void/route.ts` | 2 | Pendiente |
| Evento de hilo y auditoría | `src/lib/eventos-hilo.ts`, inserción `order_change_event`, `authorization_audit` | 2 | Pendiente |
| UI Cobro/Pedidos | `src/components/inbox/panel-pedidos-detalle.tsx`, `panel-pedidos.tsx`, textos/estados | 2 | Pendiente |
| Pruebas de integración y E2E | `tests/postgres/devoluciones.test.ts` (o suite dedicada), `tests/e2e/` + arnés | 2 | Pendiente |

**No se publica una versión intermedia** hasta que persistencia, API, UI, eventos y pruebas estén completos; la etapa 1 es un módulo puro sin consumidores (no cambia comportamiento desplegado).

## Constitution Check

| Principio | Evaluación |
|---|---|
| I Seguridad de datos | Cumple en diseño: sin secretos; devoluciones solo tras sesión y permiso; auditoría sin importes/motivos/PII; no amplía datos expuestos |
| II Soberanía | Cumple: sin dependencias nuevas; el registro es manual y no habla con pasarelas ni terceros |
| III Multi-tenancy | Cumple en diseño: toda consulta futura con `scoped()` y `organization_id` NOT NULL; recurso ajeno 404 |
| IV Idempotencia | Cumple: claves de alta y anulación únicas por pedido (índices parciales), repetición sin duplicar total/evento |
| V Verificación | Etapa 1: unitarias focalizadas verdes; etapa 2 requiere typecheck/lint/test/build, Postgres aislado con concurrencia y E2E |
| VI Specs antes de código | Cumple: contrato aprobado, spec/plan/tasks/data-model/contrato técnico antes de tocar persistencia |
| VII Trazabilidad | Decisiones D-1…D-6 resueltas y D-4/D-7 abiertas, registradas en el contrato |
| VIII Foco | Devoluciones manuales del cobro de pedidos; sin marketing ni funciones ajenas |
| IX Verificación viva | Pendiente etapa 2: E2E de UI/HTTP con mocks y camino infeliz (403/404/409/422) |

Sin violaciones que registrar en Complexity Tracking.

## Verificación

- **Etapa 1 (hecha):** `vitest run tests/unit/devoluciones.test.ts tests/unit/cobro.test.ts tests/unit/cobro-abonos.test.ts tests/unit/abonos-guard.test.ts --maxWorkers=1 --minWorkers=1` → 4 archivos / 39 pruebas en verde (17 propias + línea base), sin `.env`, BD, servicios, puerto 3100 ni Docker. No se ejecutó `typecheck` global por cambios ajenos en el checkout; el módulo es TypeScript estricto y solo importa `zod`, `@/lib/auth/roles` y `@/lib/cobro`.
- **Etapa 2 (pendiente):** `pnpm typecheck && pnpm lint && pnpm test && pnpm build` (banderas apagadas/encendidas); suite Postgres aislado para migración, idempotencia, concurrencia, invariantes y guarda de `anularAbono`; E2E HTTP/UI con mocks (`PEDIDOS=on` y apagado); actualización de una instalación con datos previos sin pasos manuales.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Carrera entre dos devoluciones o entre devolución y anulación de abono | Bloqueo `FOR NO KEY UPDATE` del pedido en todas las escrituras y relectura de sumas dentro de la transacción; Postgres aislado con concurrencia |
| Idempotencia con misma clave tras anular | Búsqueda por clave antes de validar estado/tope, como `registrarAbono`; comparar datos normalizados y devolver original |
| Clave de anulación compartida entre devoluciones | Índice único parcial `(order_id, void_idempotency_key)` y rechazo `clave_reutilizada` |
| Devolución que deja `activos < devueltos` al anular abono | Guarda pura en `puedeAnularAbonoConDevoluciones` ejecutada con el mismo bloqueo dentro de `anularAbono` |
| Tocar `order_payment` o stock por accidente | Prohibido en contrato; guardas estáticas y pruebas que comprueban que devoluciones no escriben esas tablas ni movimientos |
| Confusión de minor units | Zod entero positivo seguro + parser exacto compartido con abonos; pruebas de borde |
| Choque de migraciones con otras ramas | Equipo A coordina; tabla aditiva nueva, sin modificar tablas existentes |

## Plan breve de la siguiente etapa (persistencia / API / UI)

1. **Persistencia (tras coordinación con A):** añadir `orderRefund` a `schema.ts`, prefijo de id, `kind` aditivo en `order_change_event`; generar migración con `pnpm db:generate`; checks/índices únicos parciales del [data-model](data-model.md); no tocar `order_payment`, `inventory_*` ni `order_status_event`.
2. **Servicio:** crear `src/server/orders/devoluciones.ts` con `registrarDevolucion` y `anularDevolucion` (transacción READ COMMITTED, `FOR NO KEY UPDATE` del pedido, relectura de abonos/devoluciones activas, idempotencia de alta/anulación vía funciones puras, inserción/actualización de fila, `order_change_event`, auditoría); modificar `anularAbono` para llamar a `puedeAnularAbonoConDevoluciones` antes de actualizar; sumar helpers `totalDevuelto`/lectura de devoluciones con `scoped()`.
3. **API y DTOs:** `POST /api/orders/:id/refunds` y `POST /api/orders/:id/refunds/:refundId/void` con `PEDIDOS`, sesión, `canConfigure` (luego permisos), Zod, cabecera/cuerpo `Idempotency-Key`; exponer `order.devolucion` y `refunds` en detalle/lista con estado derivado; mapear 401/403/404/409/422; actualizar `eventos-hilo` para los dos kinds.
4. **UI:** sección «Devoluciones» en pestaña Cobro (estado, totales, lista, alta y anulación con motivo), resumen en Pedidos, textos de cancelado con devolución; accesibilidad y 44 px; textos finales según D-4.
5. **Pruebas y cierre:** unitarias de DTO/eventos/UI; Postgres aislado (concurrencia, idempotencia alta/anulación, guarda de abono, invariantes, aislamiento por organización); E2E con mocks; gates y evidencia; actualizar ficha/plan común solo cuando A integre la migración.

## Actualización etapa 2 (2026-12-23)

Implementado en copia aislada y devuelto al checkout con degradación segura en BD sin 0048: esquema `orderRefund`, migración `0048_next_gabe_jones.sql`, `src/server/orders/devoluciones.ts`, guarda en `pagos.ts`, DTO/lecturas en `detalle.ts` y `orders/route.ts`, rutas `refunds` y `refunds/:refundId/void`, eventos/auditoría, integración en `CobroPedido`, `panel-pedidos-detalle.tsx` y `orders-client.tsx`, y `tests/postgres/devoluciones.test.ts`. Verificado con PostgreSQL 16 efímero (UTF-8), migraciones, actualización 0047→0048, concurrencia y regresión; pendientes D-4/D-7, permisos 2.1/098 y arnés E2E ejecutable.
