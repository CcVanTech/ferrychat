# Devoluciones manuales · contrato funcional v1 (issue #14, C05)

**Aprobado el 23/12/2026; sustituye el borrador del mismo día.** El responsable aprobó C05 y las reglas de esta implementación: solo pedidos cancelados, devoluciones parciales o totales, correcciones únicamente por anulación auditada sin borrar, y permisos iniciales owner/admin vía `canConfigure`. Base `f502565` (`feat/issue-14-tanda-1`). **Etapa 1 entregada:** motor puro `src/lib/devoluciones.ts`, pruebas `tests/unit/devoluciones.test.ts`, y especificación [109](../../../specs/109-devoluciones-manuales/spec.md); **sin** esquema, migración, rutas, consumidores ni UI (equipo A coordina `schema.ts`/`drizzle`). [Ficha de rama](../issue-14/ramas/devoluciones.md) · [Plan](../issue-14/plan.md) · [Contrato de impuestos](../impuestos/contrato-v1.md) · [Permisos](../permisos/contrato-v1.md).

Marcas: **[A]** acuerdo aprobado · **[P]** propuesta por defecto, no acordada · **D-n** decisión (§4).

## 1. Situación actual (lectura de código; sin pruebas de devoluciones persistidas)

| # | Hallazgo | Fuente |
|---|---|---|
| H1 | Estados del pedido: `borrador`, `confirmado`, `preparando`, `entregado`, `cancelado`; `entregado` es terminal. No existe estado «devuelto». | `src/lib/pedidos-transiciones.ts` |
| H2 | No hay tabla, ruta ni pantalla de devolución. Cancelar devuelve `abonadoAlCancelarMinor` y avisa que la devolución se hace por fuera; no devuelve dinero. | `src/server/orders/service.ts`, `src/server/orders/pagos.ts` |
| H3 | `order_payment` guarda importe, método, referencia, fecha, actor, anulación (`voidedAt`, `voidByUserId`, `voidReason`) e `idempotencyKey` único por pedido (índice parcial). Abonar/anular toman `FOR NO KEY UPDATE` del pedido en READ COMMITTED. | `src/server/orders/pagos.ts`, `src/lib/db/schema.ts` |
| H4 | Con abonos activos no se vuelve a borrador (`409 abonos_activos`, PROV-01); solo dueño/admin anulan abono con motivo (PROV-02). El estado de cobro se deriva de abonos activos, nunca se guarda. | `src/lib/cobro.ts`, `src/app/api/orders/[id]/status/route.ts` |
| H5 | Al confirmar se descuenta stock por `UPDATE` condicional; al cancelar desde `confirmado`/`preparando` se repone en la misma transacción; desde `entregado` no se cancela ni se repone. Movimientos con `idempotencyKey` y ciclo. | `src/server/orders/service.ts` |
| H6 | El hilo registra `abono_registrado`/`abono_anulado` sin importe, método, referencia ni motivo. | `src/server/orders/pagos.ts`, `src/server/orders/detalle.ts` |
| H7 | El catálogo 098 no tiene clave de devoluciones; hoy las rutas de pedidos solo exigen sesión y anular usa `canConfigure`. El motor de permisos no está cableado (2.1 parcial). | `src/lib/permisos/catalogo.ts`, [contrato de permisos](../permisos/contrato-v1.md) |
| H8 | **Etapa 1:** existe motor puro `src/lib/devoluciones.ts` y pruebas unitarias; nada de eso escribe BD ni está conectado a rutas/UI. | `src/lib/devoluciones.ts`, `tests/unit/devoluciones.test.ts` |

## 2. Reglas aprobadas

### 2.1 Qué es una devolución y estados

- **Devolución manual [A]:** registro de dinero devuelto al cliente por el negocio fuera del CRM (efectivo, transferencia…). **No borra ni anula abonos [A]**, no toca `order_payment`, no ejecuta transferencias ni llama a un proveedor [A] (P5, C05). No sustituye ni modifica el estado de cobro.
- **Alcance [A] (D-1 resuelta):** solo pedidos **`cancelado`** con abonos activos. Borrador, confirmado, preparando y entregado no admiten devolución. Cancelar no crea devolución ni la presupone; el stock ya se repuso al cancelar (H5) y registrar/anular una devolución **no toca stock ni crea movimientos de inventario [A]**.
- Se admiten devoluciones parciales o totales; la suma de devoluciones activas no supera lo abonado activo. Invariante: `0 ≤ devuelto activo ≤ abonado activo`; `porDevolverMinor = abonado activo − devuelto activo` (nunca negativo).
- **Estado de devolución derivado [A]**, nunca columna; solo tiene obligación un pedido `cancelado` con abonos activos:

| Estado | Condición (pedido cancelado con abonos activos) | Texto orientativo |
|---|---|---|
| `sin_devolucion` | no es `cancelado`, o no hay abonos activos, o no hay obligación | «Sin devolución pendiente» |
| `devolucion_pendiente` | cancelado, abonado activo > 0 y devuelto = 0 | «Devolución pendiente» |
| `devolucion_parcial` | cancelado, 0 < devuelto < abonado activo | «Devolución parcial» |
| `devuelto` | cancelado, abonado activo > 0 y devuelto ≥ abonado activo | «Devuelto» (dato anómalo se muestra como devuelto, nunca negativo) |

- Un pedido no cancelado con abonos activos queda en `sin_devolucion` y `porDevolverMinor = 0`: no se ofrece devolución antes de cancelar. Un cancelado con 50 abonados y devuelto 0 muestra «Devolución pendiente» y 50 por devolver; con 20 devueltos, «Devolución parcial» y 30 por devolver; con 50, «Devuelto» y 0.
- **Cancelar:** con abonos activos el diálogo informa cuánto se registró y que la devolución es externa; cancelar no crea devolución ni la presupone. Reabrir a borrador con abonos activos sigue rechazado.

### 2.2 Registro, importes, fechas y corrección

- Campos persistidos previstos [A] (`order_refund`, a crear en la etapa 2; etapa 1 solo define el modelo en [109](../../../specs/109-devoluciones-manuales/data-model.md)): `id`, `organization_id`, `order_id`, `amount_minor`, `method`, `reference?`, `reason`, `paid_at`, `actor_user_id`, `idempotency_key?`, `voided_at?`, `voided_by_user_id?`, `void_reason?`, `void_idempotency_key?`, `created_at`.
- **Importe exacto en unidades menores [A]:** entero positivo seguro (`> 0`, `≤ Number.MAX_SAFE_INTEGER`); el parser de texto reutiliza la regla de abonos (dos decimales, sin interpretar miles). No se redondea ni se aceptan flotantes.
- **Fecha, actor, motivo, método y referencia [A] (D-6 resuelta):** `paid_at` puede omitirse en la petición y se registra el instante actual; no puede superar `ahora + TOLERANCIA_RELOJ_MS` (5 min) ni ser anterior a `customer_order.created_at − TOLERANCIA_RELOJ_MS`. `actor_user_id` sale de la sesión (nunca del cuerpo). `reason` es obligatorio (texto recortado, 1–300). `method` es una clave corta `[a-z0-9_]{1,40}` (no exige que el método siga activo en Ajustes → Pagos, porque la devolución ocurre después/cancelada); `reference` es opcional (texto recortado, hasta 200).
- **Correcciones [A] (D-3 resuelta):** una devolución no se edita ni se borra. Solo se **anula** una vez con motivo obligatorio (1–300), conservando la fila con `voided_at`, `voided_by_user_id`, `void_reason` y `void_idempotency_key`; se registra `devolucion_anulada` y la fila anulada deja de contar en el total y en el estado derivado. La anulación es definitiva; no se «desanula» (una devolución nueva con otra clave es otro hecho).
- **Stock intacto [A] (D-2 resuelta):** registrar, reintentar o anular una devolución no modifica `inventory_item.stock` ni crea `inventory_movement`; el stock del cancelado ya se repuso al cancelar. Cualquier reingreso físico de mercancía es un ajuste manual existente con actor y motivo, nunca implícito en el dinero.
- **Estados del pedido sin cambios [A]:** `customer_order.status` no cambia; `entregado` sigue terminal; no se añade `devuelto` al enum operativo.
- **Saldo de cobro intacto [A]:** devolver no escribe `order_payment` ni cambia `resumenDeCobro` (pagado/saldo/estado de cobro). «Saldo pendiente de cobro» y «por devolver» son importes distintos y visibles por separado; un cancelado no aparece en «Con saldo» aunque tenga abonos.

### 2.3 Idempotencia, concurrencia y guardas

- **Idempotencia de altas [A]:** `Idempotency-Key` opcional (cuerpo o cabecera `Idempotency-Key`, como abonos), única por pedido en índice parcial `(order_id, idempotency_key) WHERE idempotency_key IS NOT NULL`. Repetir la misma clave con los mismos datos (**importe, método, motivo y referencia normalizada**; la fecha y el actor no forman parte de la comparación) devuelve la devolución original (`200`, `created: false`) aunque después se haya anulado o el pedido haya cambiado; misma clave con datos distintos → `409 clave_reutilizada`; sin clave, cada petición es una devolución nueva. La comparación de datos y la carrera de dos altas simultáneas las cierran el bloqueo del pedido y el índice único (etapa 2); el motor puro expone la comparación.
- **Idempotencia de anulaciones [A]:** la petición de anulación puede llevar `Idempotency-Key` (cuerpo o cabecera), único por pedido para anulaciones en índice parcial `(order_id, void_idempotency_key) WHERE void_idempotency_key IS NOT NULL`. Repetir la anulación de la misma devolución con la misma clave y el mismo motivo devuelve el resultado original (`200`, `created: false`) sin duplicar evento; misma clave con otro motivo → `409 clave_reutilizada`; anular una devolución ya anulada sin clave coincidente (u otra clave) → `409 devolucion_anulada`; reutilizar una clave de anulación en otra devolución del pedido → `409 clave_reutilizada`. Sin clave, la primera anulación funciona y el reintento da `409 devolucion_anulada`.
- **Concurrencia [A]:** altas y anulaciones de devolución, registro/anulación de abonos y transiciones de cancelación/reversión se serializan con el bloqueo de la fila del pedido (`FOR NO KEY UPDATE` en `registrarAbono`/`anularAbono`; las transiciones usan `FOR UPDATE`, incompatible con ambos). En READ COMMITTED, la suma de abonos activos, la de devoluciones activas y los topes se leen **con el pedido ya bloqueado**. Dos devoluciones simultáneas de 20 con 30 por devolver: solo una se registra; la otra recibe `409 supera_por_devolver` sin efectos. Una devolución nunca se escribe si el pedido no está bloqueado y el resultado no se lee dentro de la misma transacción.
- **Proteger anularAbono [A]:** dentro de la misma transacción/bloqueo de `anularAbono`, si al anular el abono quedarían abonos activos **menores** que lo devuelto activo, se rechaza `409 devolucion_activa` y el abono sigue activo. Si caben (`activos resultantes ≥ devueltos`), la anulación funciona como hoy; anular el último abono exige antes anular las devoluciones que lo impidan. Anular una devolución baja `devuelto` y recalcula el estado/pendiente; puede habilitar después la anulación de abonos. Anular un abono ya anulado sigue `409 abono_anulado`.
- **Rechazos y códigos [A]:** alta: `409 estado_sin_devolucion` (no cancelado o sin abonos activos), `409 devuelto` (ya no queda por devolver), `409 supera_por_devolver` (importe > restante), `409 clave_reutilizada`; anulación: `409 devolucion_anulada`, `409 clave_reutilizada`; `422 invalid_body` / `fecha_invalida` en validación; `401` sin sesión, `403` sin permiso, `404` sin bandera `PEDIDOS`, recurso ajeno o inexistente. Cualquier rechazo deja todo sin cambios.

### 2.4 Permisos, auditoría, eventos e interfaz

- **Permisos iniciales [A]:** owner y administrador mediante `canConfigure` (provisional, como `abonos.anular` hoy); `member` y cualquier otro rol no pueden registrar ni anular (403). Más adelante se sustituyen por claves de permiso (`devoluciones.registrar`, `devoluciones.anular`) cuando se cablee 2.1/098; no se amplían accesos en esta etapa. La etapa 1 expone las funciones puras `puedeRegistrarDevolucion`/`puedeAnularDevolucion`.
- **Eventos de hilo [A]:** cada alta emite `order_change_event.kind = devolucion_registrada` y cada anulación `devolucion_anulada` (valores aditivos; sin importe, método, referencia ni motivo en el hilo, como abonos). El texto del hilo solo dice la acción y el folio.
- **Auditoría [A]:** `authorization_audit` con acciones `devolucion.registrar` y `devolucion.anular`, organización, actor, IDs y resultado; **sin importes, motivos, referencias, PII ni secretos**. La integración con la infraestructura de auditoría queda para la etapa 2 (2.1 parcial).
- **API interna prevista (etapa 2, con `PEDIDOS=on`):** `POST /api/orders/:id/refunds` (alta); `POST /api/orders/:id/refunds/:refundId/void` (anulación); `GET /api/orders/:id` y lista incluyen `order.devolucion` (`estado`, `abonadoMinor`, `devueltoMinor`, `porDevolverMinor`) y `refunds`. Con `PEDIDOS` apagado, 404 tras sesión. Detalle en el [contrato técnico 109](../../../specs/109-devoluciones-manuales/contracts/devoluciones.md).
- **UI prevista (etapa 2):** sección «Devoluciones» en la pestaña Cobro (total devuelto, por devolver, estado, lista con importe/método/motivo/fecha/actor y acciones de registrar/anular), resumen en Pedidos; cancelados con devolución siguen mostrando lo registrado; textos finales pendientes de D-4.

### 2.5 Fuera de alcance

No borrar abonos ni tocar `order_payment` desde devoluciones [A]; no transferencias, pasarela, conciliación bancaria ni nota crédito/factura; no recalcular totales, impuestos o descuentos históricos (F-06 de [impuestos](../impuestos/contrato-v1.md) sigue abierta para devolución por línea); no cambiar transiciones ni estados operativos; no reponer stock implícito ni crear movimientos de inventario; no notificar al cliente ni abrir mensajería; no cupos de promociones (se liberan solo al cancelar/volver a borrador, 094). La corrección es anulación, nunca edición o borrado [A].

## 3. Criterios de aceptación verificables

| ID | Dado / cuando / entonces | Estado etapa 1 |
|---|---|---|
| C05-01 | Pedido cancelado con 50 abonados / se registra devolución de 20 / «Devolución parcial», devuelto 20, por devolver 30; el abono de 50 sigue activo. | Cubierto en motor puro + test unitario |
| C05-02 | Misma devolución reintentada con la misma clave y datos (importe, método, motivo y referencia normalizada) / devuelve la original (200, `created:false`) / total y evento no se duplican. | Comparador puro probado; HTTP/BD pendiente |
| C05-03 | Misma clave con otro importe, método, motivo o referencia / 409 `clave_reutilizada` / nada cambia. | Comparador puro probado; HTTP/BD pendiente |
| C05-04 | Por devolver 30 / se intenta devolver 31 / 409 `supera_por_devolver` sin efectos; devolver 30 completa «Devuelto» y por devolver 0; otra devolución → 409 `devuelto`. | Motor puro probado |
| C05-05 | Dos devoluciones simultáneas de 20 con por devolver 30 / solo una se registra; la otra 409; devuelto total 20. | Pendiente Postgres aislado (etapa 2) |
| C05-06 | Con devolución registrada / se consulta, reimprime o devuelve el pedido / totales, líneas, impuestos, abonos, stock y movimientos de inventario intactos. | Pendiente integración/Postgres/E2E |
| C05-07 | Pedido borrador, confirmado, preparando o entregado / alta de devolución / 409 `estado_sin_devolucion`; sin sesión 401; con sesión y `PEDIDOS` apagado 404. | Elegibilidad pura probada; HTTP pendiente |
| C05-08 | Anular un abono que dejaría activos < devueltos / 409 `devolucion_activa` / abono sigue activo; anulación que sí cabe funciona como hoy; anular devolución recalcula y puede habilitar la anulación. | Guarda pura probada; servicio pendiente |
| C05-09 | Devolución registrada o anulada / el hilo muestra el evento del folio y la acción, sin importe, método, motivo ni referencia; auditoría sin PII ni importes. | Pendiente (etapa 2) |
| C05-10 | Persona sin permiso llama directo a la ruta / 403 sin efectos; recurso de otra organización / 404. | Permisos puros probados; HTTP pendiente |
| C05-11 | Estado derivado en: sin abonos; no cancelado; cancelado con 50 y devuelto 0; devuelto 20; devuelto 50 / estado y `porDevolverMinor` correctos en detalle, lista y motor. | Motor puro probado; API/UI pendiente |
| C05-12 | Devolución activa / se anula con motivo / conserva fila marcada anulada, sale del total y recalcula estado/pendiente; repetir misma clave y motivo devuelve la anulación original; otra clave o sin clave sobre ya anulada → 409 `devolucion_anulada`; misma clave y otro motivo → 409 `clave_reutilizada`; nunca se borra ni edita. | Motor puro y evaluador de anulación probados; persistencia/HTTP pendiente |
| C05-13 | Alta con importe no entero, cero, negativo o fuera de rango seguro / 422 sin efectos; fecha futura o anterior al pedido fuera de tolerancia / 422; método/motivo/referencia inválidos / 422; importe exacto en minor y método/referencia/fecha/actor guardados. | Validación pura/Zod probada; persistencia pendiente |

## 4. Decisiones

- **D-1 [A] ¿Solo cancelados?** Resuelta: sí; entregados y devolución de mercancía quedan fuera de 2.4.
- **D-2 [A] ¿Reingreso de stock?** Resuelta: nunca automático; no se crea movimiento de inventario. Si hay mercancía física que reingresa, es un ajuste manual separado; cualquier movimiento propio de devolución queda fuera de C05.
- **D-3 [A] ¿Corrección de una devolución?** Resuelta: no se edita ni borra; se anula una vez con motivo obligatorio, conservando fila y evento; idempotencia de anulación según §2.3.
- **D-4 [P] Presentación:** textos finales y qué ve cada perfil quedan pendientes; las etiquetas del motor son orientativas y se ajustan con la UI (etapa 2).
- **D-5 [A] Permisos iniciales:** owner/admin con `canConfigure` (provisional); claves `devoluciones.registrar`/`devoluciones.anular` y catálogo 098 cuando se cablee 2.1.
- **D-6 [A] Método/referencia/fecha/actor:** resuelta: se registran método corto (no exige método activo de cobro), referencia opcional, fecha con tolerancia y actor de sesión.
- **D-7 [P] ADR de fotografía financiera:** pendiente ([decisiones](../issue-14/decisiones.md)); F-06 de impuestos abierta. No bloquea el registro manual de C05; sí cualquier recálculo fiscal futuro.

## 5. Dependencias y evidencia actual

- **Depende de:** 2.1 (permisos y auditoría; hoy parcial, D-4/D-5/D-10 abiertas), cierre de T3 y `PEDIDOS=on`. Reutiliza el bloqueo e idempotencia de 090 y no altera 094. La etapa 2 requiere coordinación con equipo A para `src/lib/db/schema.ts` y `drizzle/` (migración aditiva generada, nunca a mano).
- **Etapa 1 (esta entrega):** `src/lib/devoluciones.ts`, `tests/unit/devoluciones.test.ts` (17 pruebas focalizadas con 1 worker en verde), actualización de este contrato, [ficha de rama](../issue-14/ramas/devoluciones.md) y `specs/109-devoluciones-manuales/` (`spec`, `plan`, `tasks`, `data-model`, `contracts/devoluciones.md`). No se tocaron esquema, migraciones, rutas, UI, consumidores ni plan común. La validación pura **no** sustituye las garantías de BD/concurrencia de la etapa 2.
- **Línea base protegida:** pruebas existentes `cobro`, `cobro-abonos`, `abonos-guard` siguen en verde; `tests/postgres/cobro.test.ts` cubre la concurrencia/idempotencia de abonos y cancelación, pero no se ejecutó aquí (sin BD/servicios).
