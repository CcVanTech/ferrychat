# Modelo de datos 109 — Devoluciones manuales

**Etapa 1 no toca `src/lib/db/schema.ts` ni `drizzle/`:** este documento fija el modelo que la etapa 2 implementará cuando equipo A libere/coordine la migración. La etapa 1 solo aporta el motor puro `src/lib/devoluciones.ts` y sus pruebas.

## Tabla nueva prevista: `order_refund`

Todas las tablas de dominio llevan `organization_id` NOT NULL y las consultas usan `scoped()`.

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `text` PK | Prefijo nuevo previsto en `src/lib/db/ids.ts` (`orderRefund`, p. ej. `rfd_…`), a añadir en etapa 2 |
| `organization_id` | `text` NOT NULL FK `organization.id` ON DELETE CASCADE | Aislamiento obligatorio |
| `order_id` | `text` NOT NULL FK `customer_order.id` ON DELETE CASCADE | Pedido devuelto; índice org-first |
| `amount_minor` | `bigint` (`mode: "number"`) NOT NULL | CHECK `> 0`; entero seguro en aplicación |
| `method` | `text` NOT NULL | Clave corta `[a-z0-9_]{1,40}`; no exige método activo en Ajustes → Pagos |
| `reference` | `text` NULL | Opcional, ≤200 recortada |
| `reason` | `text` NOT NULL | Obligatorio, 1–300 recortado |
| `paid_at` | `timestamp` NOT NULL | Fecha del hecho; default de aplicación `now` si se omite; no futura ni anterior al pedido fuera de tolerancia 5 min |
| `actor_user_id` | `text` NULL FK `user.id` ON DELETE SET NULL | Actor de sesión que registró |
| `idempotency_key` | `text` NULL | Clave de idempotencia del alta |
| `voided_at` | `timestamp` NULL | Anulación: fecha del hecho; una fila anulada no cuenta |
| `voided_by_user_id` | `text` NULL FK `user.id` ON DELETE SET NULL | Actor que anuló |
| `void_reason` | `text` NULL | Motivo obligatorio al anular, 1–300 |
| `void_idempotency_key` | `text` NULL | Clave de idempotencia de la anulación |
| `created_at` | `timestamp` NOT NULL defaultNow | Alta de la fila |

### Índices, checks y unicidad (etapa 2)

- `index("order_refund_org_order_idx").on(organization_id, order_id, created_at)` (o `paid_at`; la consulta ordena por `paid_at DESC, id DESC` como abonos) para leer devoluciones del pedido.
- `uniqueIndex("order_refund_order_idempotency_uq").on(order_id, idempotency_key).where(idempotency_key IS NOT NULL)` para idempotencia de altas por pedido.
- `uniqueIndex("order_refund_order_void_idempotency_uq").on(order_id, void_idempotency_key).where(void_idempotency_key IS NOT NULL)` para idempotencia de anulaciones por pedido (impide compartir clave entre devoluciones del mismo pedido).
- `check("order_refund_amount_positive", amount_minor > 0)`.
- Opcional defensivo: `check` de coherencia de anulación (`voided_at IS NULL OR (void_reason IS NOT NULL AND length(trim(void_reason)) > 0)`); la lógica de aplicación sigue siendo la puerta principal.
- No hay CHECK suficiente para invariantes entre tablas (`sum devoluciones activas <= sum abonos activos`, `abonado activo >= devuelto activo`): las garantizan la transacción y el bloqueo del pedido en el servicio, con pruebas Postgres aisladas.

## Relaciones y cambios ajenos

- `order_refund` es hija de `customer_order` y de `organization`; no altera `order_payment`, `order_status_event`, `inventory_item` ni `inventory_movement`.
- **No** se añade columna `devuelto` ni estado `devuelto` al pedido: todo es derivado (`resumenDeDevolucion`) a partir de filas `order_refund` activas y `order_payment` activas.
- `order_change_event.kind` admite valores aditivos en el enum TypeScript `devolucion_registrada` y `devolucion_anulada` (la columna es `text`; no requiere nuevo tipo SQL, pero sí actualizar el enum de Drizzle al tocar el esquema en etapa 2).
- `authorization_audit` (098) registra acciones `devolucion.registrar` y `devolucion.anular` sin importes, motivos, referencias ni PII; su cableado definitivo depende de 2.1.

## Migración y reversión (etapa 2)

- Cambio aditivo en `src/lib/db/schema.ts` + `pnpm db:generate` (nunca editar SQL a mano); las instalaciones existentes actualizan sin pasos manuales.
- `order_payment` y `inventory_movement` no se modifican; sus datos y constraints actuales permanecen.
- Reversión de emergencia: retirar consumidores/rutas y luego la rama; la tabla nueva queda vacía en instalaciones que no registraron devoluciones. Si ya hay datos, no se borra la tabla sin respaldo (política general de migraciones).
- Coordinación: equipo A es el único que toca `schema.ts`/`drizzle/` en esta tanda; esta spec no incluye migración ejecutada ni número de migración asignado.

## Correspondencia con el motor puro (etapa 1)

| Concepto puro (`src/lib/devoluciones.ts`) | Origen futuro |
|---|---|
| `MovimientoDeImporte { amountMinor, voidedAt? }` | Filas de `order_payment` (abonos) y `order_refund` (devoluciones) mapeadas a `amount_minor`/`voided_at` |
| `resumenDeDevolucion({ estadoPedido, abonos, devoluciones })` | `order.status` + filas activas del pedido bajo `scoped()` |
| `validarAltaDevolucion(...)` | Guarda previa al INSERT dentro de la transacción con pedido bloqueado |
| `compararAltaDevolucion(prev, nueva)` | Búsqueda por `(order_id, idempotency_key)` antes de validar estado/tope |
| `evaluarAnulacionDevolucion(...)` | Búsqueda de la fila por `(order_id, id)` y evaluación antes de actualizar columnas de anulación |
| `puedeAnularAbonoConDevoluciones(...)` | Guarda dentro de `anularAbono` antes de marcar `voided_at` del abono |
| `revisarFechaDeDevolucion(...)` | Validación de `paid_at` frente a `customer_order.created_at` y `ahora` (tolerancia 5 min) |
| `registrarDevolucionSchema` / `anularDevolucionSchema` | Validación Zod de cuerpo/parámetros en la ruta HTTP |

## Garantías que la etapa 1 no puede dar

Sin transacción ni bloqueo reales, el motor puro no impide carreras entre dos peticiones. La etapa 2 debe: abrir transacción READ COMMITTED, bloquear `customer_order` con `FOR NO KEY UPDATE`, releer sumas activas y devoluciones, hacer cumplir los índices únicos y escribir fila+evento+auditoría atómicamente. Hasta entonces no se puede afirmar C05-05 (concurrencia) ni C05-06 (integridad persistida).

## Estado etapa 2 (2026-12-23)

Generada la migración aditiva `drizzle/0048_next_gabe_jones.sql` (+ `meta/0048_snapshot.json` y journal) con la tabla `order_refund` descrita arriba, sus FKs/CHECK/índices únicos parciales y el prefijo `rfd_` en `src/lib/db/ids.ts`; `order_change_event.kind` amplía su enum TS. Verificado en PostgreSQL 16 efímero: aplicación completa, actualización 0047→0048 conservando pedido y abono, y degradación segura del checkout cuando la tabla no existe (demo 3100).
