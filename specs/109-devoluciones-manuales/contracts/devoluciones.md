# Contrato técnico 109 — Devoluciones manuales

**Base:** `f502565` · **Fecha:** 2026-12-23 · **Contrato funcional:** [contrato-v1](../../../docs/contratos/devoluciones/contrato-v1.md) (aprobado). **Etapa 1 implementada:** `src/lib/devoluciones.ts`, `tests/unit/devoluciones.test.ts`. **Etapa 2 pendiente:** persistencia, servicio, rutas y UI; equipos A coordina `schema.ts`/`drizzle/`.

## 1. Módulo puro (`src/lib/devoluciones.ts`)

Sin Drizzle, sin red y sin escritura de BD. Importa solo `zod`, `@/lib/auth/roles` (`canConfigure`) y `@/lib/cobro` (`TOLERANCIA_RELOJ_MS`, `importeDeAbono`).

### 1.1 Tipos y constantes

- `MovimientoDeImporte = { amountMinor: number; voidedAt?: Date | string | null }`.
- `ESTADOS_DE_DEVOLUCION = ["sin_devolucion", "devolucion_pendiente", "devolucion_parcial", "devuelto"]`.
- `ETIQUETA_ESTADO_DE_DEVOLUCION`: `Sin devolución pendiente`, `Devolución pendiente`, `Devolución parcial`, `Devuelto` (etiquetas provisionales de D-4).
- `claveDeDevolucionSchema = z.string().trim().min(1).max(200)`.
- `pedidoDeDevolucionSchema = { id: 1..100 }`; `devolucionDePedidoSchema = { id, refundId }` (ambos 1..100).

### 1.2 Funciones

| Export | Contrato |
|---|---|
| `resumenDeDevolucion({ estadoPedido, abonos, devoluciones })` | Suma solo filas activas con `amountMinor` entero seguro > 0 (ignora anuladas e inválidas; una suma que desborda el rango seguro se omite defensivamente). Solo `estadoPedido === "cancelado"` con abonos activos > 0 genera estado distinto de `sin_devolucion`; en ese caso `devolucion_pendiente` si devuelto = 0, `devolucion_parcial` si 0 < devuelto < abonado, `devuelto` si devuelto ≥ abonado. `porDevolverMinor = max(0, abonado − devuelto)` y es 0 fuera de alcance (nunca negativo). |
| `validarAltaDevolucion({ estadoPedido, abonos, devoluciones, amountMinor })` | Orden de rechazo: `importe_invalido` (no entero seguro > 0), `estado_sin_devolucion` (no cancelado o sin abonos activos), `devuelto` (ya no queda nada), `supera_por_devolver` (importe > restante). Éxito: `{ ok: true, resumen, porDevolverRestanteMinor }`, donde `resumen` incluye la devolución hipotética con su estado resultante y `porDevolverRestanteMinor = resumen.porDevolverMinor`. No escribe nada ni sustituye bloqueo/índice único. |
| `compararAltaDevolucion(previa, nueva)` | `previa` nula → `"nueva"`. Mismos datos (`amountMinor`, `method`, `reason`, `reference` normalizados con `trim`; fecha y actor no cuentan) → `"repetida"`; cualquier diferencia → `"clave_reutilizada"`. La repetición aplica aunque la previa esté anulada. |
| `evaluarAnulacionDevolucion({ devolucion, motivo, idempotencyKey })` | Devolución activa (`!voidedAt`) → `{ accion: "anular", created: true }`. Ya anulada: misma `voidIdempotencyKey` y mismo motivo normalizado → `{ accion: "repetida", created: false }`; misma clave y otro motivo → `{ accion: "rechazo", reason: "clave_reutilizada" }`; sin clave coincidente (otra clave, vacía o `null` guardado) → `{ accion: "rechazo", reason: "devolucion_anulada" }`. |
| `puedeAnularAbonoConDevoluciones({ abonos, abonoAmountMinor, devoluciones })` | `abonos` incluye el abono a anular; calcula activos y devueltos con las mismas reglas de suma. Si `abonadoActivo − abonoAmountMinor < devueltoActivo` → `{ ok: false, reason: "devolucion_activa" }`; si no, `{ ok: true }`. Borde exacto `activos = devueltos` permitido. |
| `revisarFechaDeDevolucion({ paidAt, pedidoCreadoEn, ahora })` | Fecha inválida (NaN) → `fecha_invalida`; `paidAt > ahora + 5 min` → `fecha_futura`; `paidAt < creado − 5 min` → `fecha_anterior_al_pedido`; bordes exactos permitidos. |
| `importeDeDevolucion(texto)` | Delega en el parser exacto de abonos: dos decimales (`50` → `5000`, `20,5` → `2050`), sin interpretar miles ni exponentes; inválido → `null`. |
| `puedeRegistrarDevolucion(rol)` / `puedeAnularDevolucion(rol)` | `canConfigure(rol)` (owner/admin); provisional hasta cablear permisos 098/2.1. `member`, `null` y otros roles → `false`. |

### 1.3 Schemas Zod

- `registrarDevolucionSchema` (estricto): `amountMinor` entero positivo ≤ `MAX_SAFE_INTEGER`; `method` recortado `/^[a-z0-9_]{1,40}$/`; `reason` recortado 1..300; `reference` recortada ≤200 opcional; `paidAt` ISO con zona opcional, no futura más de 5 min (se transforma a `Date`); `idempotencyKey` opcional `claveDeDevolucionSchema`. Claves extra → inválido.
- `anularDevolucionSchema` (estricto): `reason` recortado 1..300; `idempotencyKey` opcional; claves extra → inválido.

## 2. Persistencia futura y garantías de BD

- Tabla `order_refund` e índices en [data-model](../data-model.md); migración aditiva generada en etapa 2, sin modificar `order_payment` ni inventario.
- Toda operación de escritura (`registrarDevolucion`, `anularDevolucion`, `anularAbono`) abre transacción READ COMMITTED y toma `FOR NO KEY UPDATE` de la fila `customer_order` con `scoped(org)`. Las transiciones de estado usan `FOR UPDATE`, incompatible con ese lock; todas se serializan.
- Con el pedido bloqueado se leen: filas de `order_payment` activas del pedido, filas de `order_refund` activas del pedido y (para anular) la devolución objetivo. Los cálculos y rechazos usan las funciones puras de §1 antes de insertar/actualizar.
- Al alta: si viene `idempotencyKey`, buscar por `(order_id, idempotency_key)` **antes** de validar estado/tope; si existe, `compararAltaDevolucion` decide repetición (devolver fila original, `created:false`) o `409 clave_reutilizada`. Si no existe, `validarAltaDevolucion`; insertar fila con actor de sesión; insertar `order_change_event` `devolucion_registrada` y auditoría en la misma transacción. Choque concurrente de clave única: tras el lock no debe ocurrir; si el índice único se dispara por otra vía, traducir a `clave_reutilizada` sin efectos.
- Al anular: bloquear pedido, leer fila `(id, order_id, org)`; `evaluarAnulacionDevolucion` decide `anular`, `repetida` (devolver fila original, `created:false`) o rechazo; si `anular`, actualizar `voided_at = clock_timestamp()`, actor, motivo y `void_idempotency_key` (si vino), insertar evento `devolucion_anulada` y auditoría. La fila nunca se borra ni se edita en otros campos. Un índice único de `void_idempotency_key` por pedido rechaza reutilizar la clave en otra devolución.
- En `anularAbono`: conservar el bloqueo actual; antes de actualizar el abono, sumar abonos activos y devoluciones activas y llamar `puedeAnularAbonoConDevoluciones`; si rechaza devolver `devolucion_activa` (la ruta mapea `409`) sin escribir evento ni cambiar la fila; si permite, seguir con la anulación actual (`abono_anulado`).
- Invariante `devuelto activo ≤ abonado activo` no es un CHECK SQL entre tablas: la sostienen el bloqueo y el orden de las operaciones. Pruebas Postgres aisladas con dos conexiones deben cubrir carreras de altas, altas vs anulación de abono, anulación de devolución vs anulación de abono y reintentos.

## 3. Errores y códigos (contrato con la capa HTTP de etapa 2)

| Caso | HTTP | `code` / `reason` |
|---|---|---|
| Sin sesión | 401 | `unauthorized` (patrón `withAuth`) |
| Rol no autorizado | 403 | `forbidden` |
| `PEDIDOS` apagado, pedido o devolución inexistente/de otra organización | 404 | `pedidos_disabled` / `not_found` |
| Pedido no cancelado o cancelado sin abonos activos | 409 | `estado_sin_devolucion` |
| Cancelado con abonos pero ya nada por devolver | 409 | `devuelto` |
| Importe mayor al restante | 409 | `supera_por_devolver` |
| Misma clave de alta con datos distintos | 409 | `clave_reutilizada` |
| Devolución ya anulada sin clave coincidente | 409 | `devolucion_anulada` |
| Misma clave de anulación con otro motivo / usada en otra devolución | 409 | `clave_reutilizada` |
| Anular abono dejaría activos < devueltos | 409 | `devolucion_activa` |
| Cuerpo/params/datos inválidos | 422 | `invalid_body` / `invalid_path` |
| Fecha anterior a creación o fecha inválida | 422 | `fecha_invalida` (futura se rechaza en Zod como `invalid_body`, convención 090) |

## 4. API interna futura (etapa 2; hoy no existen rutas)

Con `PEDIDOS=on`; con la bandera apagada, 404 después de sesión.

| Operación | Petición | Respuesta feliz |
|---|---|---|
| `POST /api/orders/:id/refunds` | Cuerpo `registrarDevolucionSchema`; `Idempotency-Key` por cabecera o `idempotencyKey` en cuerpo (si vienen ambas y difieren → `422 clave_invalida`, patrón abonos) | `201 { refund, detalle, created: true }` nueva; `200 { refund, detalle, created: false }` repetición |
| `POST /api/orders/:id/refunds/:refundId/void` | Cuerpo `anularDevolucionSchema`; `Idempotency-Key` por cabecera o cuerpo con la misma regla | `200 { refund, detalle, created: true }` primera anulación; `200 { refund, detalle, created: false }` repetición idempotente |
| `GET /api/orders/:id` y lista | — | Añaden `order.devolucion = { estado, abonadoMinor, devueltoMinor, porDevolverMinor }` y `refunds` (filas con importe, método, referencia, motivo, fecha, actor, anulación) de forma aditiva; el DTO exacto se fija en la etapa 2 sin romper campos existentes |

Reglas de ruta: `route.ts` solo exporta handlers; lógica en `src/server/orders/`; validación con Zod (`parseBody`); `withAuth`; `scoped()`; sin tocar `order_payment` desde las devoluciones. Eventos de hilo: `devolucion_registrada` y `devolucion_anulada` en `order_change_event.kind`, texto sin importe/método/referencia/motivo. Auditoría: `devolucion.registrar` / `devolucion.anular` sin importes/PII/motivos.

## 5. Interfaz (etapa 2)

- Pestaña Cobro: sección «Devoluciones» con estado derivado, total abonado/devuelto/por devolver, lista y acciones de registrar y anular (motivo obligatorio); los cancelados con devolución siguen mostrando lo registrado.
- Lista Pedidos: resumen del estado de devolución en cancelados con abonado activo; no mostrar «por devolver» en pedidos no cancelados.
- Diálogo de cancelación: conservar el aviso de que la devolución es externa; no crear devolución automáticamente.
- Textos finales/visibilidad por perfil: D-4 abierta; etiquetas actuales del motor son provisionales.

## 6. Frontera etapa 1 / etapa 2

| Validado en etapa 1 (puro, con tests) | Garantizado solo en etapa 2 (BD/servicio/HTTP) |
|---|---|
| Estados derivados y topes; rechazo de exceso y de no elegibles | Bloqueo real del pedido, serialización y ausencia de carreras |
| Comparación de idempotencia y evaluación de anulación | Índices únicos parciales, búsqueda previa bajo lock, atomicidad fila+evento+auditoría |
| Guarda de `anularAbono` y recálculo tras anular devolución | Llamada real dentro de `anularAbono` y persistencia de la anulación |
| Importes/fechas/schemas/permissions provisionales | Transacción, `scoped()`, FK, migración, códigos HTTP, auditoría y UI |

## 7. Estado etapa 2 implementado (2026-12-23)

- Servicio `src/server/orders/devoluciones.ts`: `registrarDevolucion`, `anularDevolucion`, `datosDeDevolucionDePedidos`/`datosDeDevolucionDePedido`, `tablaDeDevolucionesDisponible`; rutas `POST /api/orders/:id/refunds` y `POST /api/orders/:id/refunds/:refundId/void`; auditoría `devolucion.registrar`/`devolucion.anular` (catálogo cerrado ampliado, objetivo `pedido`, sin datos sensibles).
- Detalle/lista: `order.devolucion` es el resumen derivado; `refunds` viaja solo para owner/admin. Para otros roles no se seleccionan ni serializan motivo, referencia, actor ni anulación. Si `to_regclass('public.order_refund')` es nulo (demo 3100 con solo 0047), detalle/lista omiten los campos nuevos, `anularAbono` omite la guarda y las rutas nuevas responden 404, sin romper el pedido existente.
- Respuestas HTTP verificadas en `tests/postgres/devoluciones.test.ts`: `201/200` alta, `200` anulación con `created`, `409` (`estado_sin_devolucion`, `devuelto`, `supera_por_devolver`, `clave_reutilizada`, `devolucion_anulada`, `devolucion_activa`), `422` (`invalid_body`, `clave_invalida`, `fecha_invalida`), `403`, `404`, `401`.
- Pendiente: E2E de navegador/arnés, textos finales D-4, decisión D-7 y claves de permiso 098/2.1.
