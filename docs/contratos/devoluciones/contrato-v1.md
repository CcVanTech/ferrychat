# Devoluciones manuales · contrato funcional v1 (issue #14, C05)

**Borrador verificable, 23/12/2026.** Concreta C05 del [contrato funcional](../issue-14/contrato-v1.md) y P5 de [decisiones](../issue-14/decisiones.md). No existe código de devoluciones en `feat/issue-14-tanda-1` (`0390a0e`): hoy solo hay cancelación y abonos ([spec 090](../../../specs/090-cobro-y-abonos/spec.md)). [Ficha de rama](../issue-14/ramas/devoluciones.md) · [Plan](../issue-14/plan.md) · [Contrato de impuestos](../impuestos/contrato-v1.md) · [Permisos](../permisos/contrato-v1.md).

Marcas: **[A]** acuerdo aprobado · **[P]** propuesta por defecto, no acordada · **D-n** decisión abierta (§4).

## 1. Situación actual (lectura de código; sin pruebas de devoluciones)

| # | Hallazgo | Fuente |
|---|---|---|
| H1 | Estados del pedido: `borrador`, `confirmado`, `preparando`, `entregado`, `cancelado`; `entregado` es terminal. No existe estado «devuelto». | `src/lib/pedidos-transiciones.ts` |
| H2 | No hay tabla, ruta ni pantalla de devolución. Cancelar devuelve `abonadoAlCancelarMinor` y avisa que la devolución se hace por fuera; no devuelve dinero. | `src/server/orders/service.ts`, `src/server/orders/pagos.ts` |
| H3 | `order_payment` guarda importe, método, referencia, fecha, actor, anulación (`voidedAt`, `voidByUserId`, `voidReason`) e `idempotencyKey` único por pedido (índice parcial). Abonar/anular toman `FOR NO KEY UPDATE` del pedido en READ COMMITTED. | `src/server/orders/pagos.ts`, `src/lib/db/schema.ts` |
| H4 | Con abonos activos no se vuelve a borrador (`409 abonos_activos`, PROV-01); solo dueño/admin anulan abono con motivo (PROV-02). El estado de cobro se deriva de abonos activos, nunca se guarda. | `src/lib/cobro.ts`, `src/app/api/orders/[id]/status/route.ts` |
| H5 | Al confirmar se descuenta stock por `UPDATE` condicional; al cancelar desde `confirmado`/`preparando` se repone en la misma transacción; desde `entregado` no se cancela ni se repone. Movimientos con `idempotencyKey` y ciclo. | `src/server/orders/service.ts` |
| H6 | El hilo registra `abono_registrado`/`abono_anulado` sin importe, método, referencia ni motivo. | `src/server/orders/pagos.ts`, `src/server/orders/detalle.ts` |
| H7 | El catálogo 098 no tiene clave de devoluciones; hoy las rutas de pedidos solo exigen sesión y anular usa `canConfigure`. El motor de permisos no está cableado (2.1 parcial). | `src/lib/permisos/catalogo.ts`, [contrato de permisos](../permisos/contrato-v1.md) |

## 2. Reglas propuestas

### 2.1 Qué es una devolución y estados

- **Devolución manual [A]:** registro de dinero devuelto al cliente por el negocio fuera del CRM (efectivo, transferencia…). **No borra ni anula abonos [A]**, no ejecuta transferencias ni llama a un proveedor [A] (P5, C05). No sustituye ni modifica el estado de cobro.
- Un pedido admite varias devoluciones parciales; la suma no supera lo abonado activo [P].
- **Estado de devolución derivado [P]**, nunca columna: se calcula con abonos activos y devoluciones registradas, igual que `resumenDeCobro`:

| Estado | Condición | Texto orientativo |
|---|---|---|
| `sin_devolucion` | no hay abonos activos o no hay obligación de devolver | «Sin devolución pendiente» |
| `devolucion_pendiente` | abonado activo > 0 y devuelto = 0 | «Devolución pendiente» |
| `devolucion_parcial` | 0 < devuelto < abonado activo | «Devolución parcial» |
| `devuelto` | abonado activo > 0 y devuelto = abonado activo | «Devuelto» (D-4) |

- `porDevolverMinor = abonadoActivoMinor − devueltoMinor`; nunca negativo.
- **Alcance [P]:** se registra devolución solo en pedido **`cancelado`** con abonos activos (caso C05: 50 abonados al cancelar → 50 por devolver). Borrador, confirmado, preparando y entregado no admiten devolución; la devolución de mercancía tras entrega queda en D-1.
- **Cancelar:** con abonos activos el diálogo informa cuánto se registró y que la devolución es externa; cancelar no crea devolución ni la presupone. Un cancelado con abonos muestra su estado de devolución y el importe por devolver. Reabrir a borrador con abonos activos sigue rechazado.

### 2.2 Registro, saldo y stock

- Campos propuestos [P]: `id`, `organization_id`, `order_id`, `amount_minor` (entero > 0), `paid_at` (fecha/hora del hecho, no futura más allá de `TOLERANCIA_RELOJ_MS`, no anterior a `customer_order.created_at`), `reason` (obligatorio), `reference` (opcional), `actor_user_id`, `idempotency_key`, `created_at`.
- **Invariante «devuelto ≤ abonado activo»:** la sostiene el bloqueo del pedido (`FOR NO KEY UPDATE` en `customer_order`, misma transacción) y la puerta única de escritura; no la UI. Se propone guarda estática análoga a `tests/unit/abonos-guard.test.ts` [P]. La base no tiene CHECK suficiente para sumas entre tablas.
- **Saldo de cobro intacto:** devolver no escribe `order_payment` ni cambia `resumenDeCobro` (pagado/saldo/estado de cobro). «Saldo pendiente de cobro» y «por devolver» son importes distintos y visibles por separado; un cancelado no aparece en «Con saldo» aunque tenga abonos.
- **Stock intacto [P]:** registrar, reintentar o completar una devolución no modifica `inventory_item.stock` ni crea `inventory_movement`. El stock del cancelado ya se repuso al cancelar (H5). Si hay mercancía física que reingresa, es un ajuste manual existente (con actor y motivo) o decisión aparte (D-2); nunca implícito en el dinero.
- **Estados del pedido sin cambios:** `customer_order.status` no cambia; `entregado` sigue terminal; no se añade `devuelto` al enum operativo.

### 2.3 Idempotencia y concurrencia

- `Idempotency-Key` opcional (cuerpo o cabecera, como abonos), única por pedido en índice parcial [P]. Repetir misma clave con mismos datos (importe, motivo, referencia) devuelve la devolución original (`200`, `created:false`) aunque el pedido haya cambiado después; misma clave con datos distintos → `409 clave_reutilizada`. Sin clave, cada petición es una devolución nueva.
- Concurrencia: dos devoluciones simultáneas se serializan por el bloqueo del pedido; solo caben si su suma ≤ `porDevolverMinor`; la perdedora recibe `409` sin efectos (patrón 090).
- **Devolución vs anulación de abono:** mismo bloqueo. Anular un abono que dejaría `abonado activo < devuelto` se rechaza [P] (propuesta `409 devolucion_activa`), conservando la fila y la invariante. Anular abonos que sí caben funciona como hoy; anular un abono ya anulado sigue `409 abono_anulado`.
- Devolver con `porDevolverMinor = 0` o en estado no elegible → `409` (`devuelto`/`estado_sin_devolucion`), sin cambios. Un reintento con importe mayor al restante se rechaza.
- Transiciones concurrentes (`cancelar`, `volver a borrador`) y devolución comparten el bloqueo del pedido; nada queda a medias.

### 2.4 Auditoría, permisos y API

- Cada fila conserva actor, fecha y motivo; cada alta emite `order_change_event` con `kind` nuevo `devolucion_registrada` (enum aditivo, sin importe, motivo ni referencia en el hilo, como abonos). Si se admite corrección (D-3), `devolucion_anulada` conserva la fila.
- Auditoría sensible propuesta [P] en `authorization_audit`: acción `devolucion.registrar`, IDs y resultado; sin importes, PII ni motivos libres (ver [auditoría](../permisos/auditoria.md)).
- Permiso propuesto [P]: `devoluciones.registrar` (módulo `pedidos`, sin alcance de credencial). Perfiles iniciales: D-5. Hasta cablear 2.1, rige `canConfigure` como en `abonos.anular` (provisional), sin ampliar accesos hoy.
- API propuesta [P] con `PEDIDOS=on`: `POST /api/orders/:id/refunds` (`amountMinor`, `reason`, `paidAt?`, `reference?`, `idempotencyKey?`); `GET /api/orders/:id` y lista incluyen `order.devolucion` (`estado`, `abonadoMinor`, `devueltoMinor`, `porDevolverMinor`) y `refunds`. Errores: `401` sin sesión, `404` sin bandera o recurso ajeno, `403` sin permiso, `409 supera_por_devolver|estado_sin_devolucion|clave_reutilizada|devolucion_activa`, `422 invalid_body|fecha_invalida`. Con `PEDIDOS` apagado, 404 tras sesión.
- UI propuesta [P]: sección «Devoluciones» en la pestaña Cobro (total devuelto, por devolver, estado, lista con importe/motivo/fecha/actor y acción de registrar) y resumen en Pedidos; los cancelados con devolución siguen mostrando lo registrado.

### 2.5 Fuera de alcance

No borrar abonos ni tocar `order_payment` desde devoluciones [A]; no transferencias, pasarela, conciliación bancaria ni nota crédito/factura; no recalcular totales, impuestos o descuentos históricos (F-06 de [impuestos](../impuestos/contrato-v1.md) sigue abierta para devolución por línea); no cambiar transiciones ni estados operativos; no reponer stock implícito; no notificar al cliente ni abrir mensajería; no cupos de promociones (se liberan solo al cancelar/volver a borrador, 094).

## 3. Criterios de aceptación verificables

| ID | Dado / cuando / entonces |
|---|---|
| C05-01 | Pedido cancelado con 50 abonados / se registra devolución de 20 / «Devolución parcial», devuelto 20, por devolver 30; el abono de 50 sigue activo. |
| C05-02 | Misma devolución reintentada con la misma clave y datos / devuelve la original (200) / total y evento no se duplican. |
| C05-03 | Misma clave con otro importe o motivo / 409 `clave_reutilizada` / nada cambia. |
| C05-04 | Por devolver 30 / se intenta devolver 31 / 409 sin efectos; devolver 30 completa «Devuelto» y por devolver 0; otra devolución → 409. |
| C05-05 | Dos devoluciones simultáneas de 20 con por devolver 30 / solo una se registra; la otra 409; devuelto total 20. |
| C05-06 | Con devolución registrada / se consulta, reimprime o devuelve el pedido / totales, líneas, impuestos y abonos no cambian; stock y movimientos de inventario intactos. |
| C05-07 | Pedido borrador, confirmado, preparando o entregado / POST refunds / 409 `estado_sin_devolucion`; sin sesión 401; con sesión y `PEDIDOS` apagado 404. |
| C05-08 | Anular un abono que dejaría activos < devueltos / 409 `devolucion_activa` / abono sigue activo; anulación que sí cabe funciona como hoy. |
| C05-09 | Devolución registrada / el hilo muestra el evento con folio y acción, sin importe, motivo ni referencia; auditoría sin PII ni importes. |
| C05-10 | Persona sin permiso / llama directo a la ruta / 403 sin efectos; recurso de otra organización / 404. |
| C05-11 | Estado derivado en: sin abonos; cancelado con 50 y devuelto 0; devuelto 20; devuelto 50 / estado y `porDevolverMinor` correctos en detalle y lista. |

## 4. Dependencias y decisiones abiertas

- **Depende de:** 2.1 (permisos y auditoría; hoy parcial, D-4/D-5/D-10 abiertas), cierre de T3 y `PEDIDOS=on`. Reutiliza el bloqueo e idempotencia de 090 y no altera 094.
- **D-1 [P] ¿Solo cancelados?** Propuesta: sí; entregados y devolución de mercancía quedan fuera de 2.4.
- **D-2 [P] ¿Reingreso de stock?** Propuesta: nunca automático; ajuste manual separado. Si se quiere movimiento propio `devolucion`, decidir permiso, motivo y cantidad/unidad.
- **D-3 [P] ¿Corrección de una devolución?** Propuesta: no se edita ni borra; una devolución es definitiva (un error se compensa con otra o queda documentado). Si se permite anular: motivo obligatorio, conservar fila, `devolucion_anulada`, bloquear si deja otra invariante en riesgo.
- **D-4 Presentación:** textos finales (`Devuelto` vs «Devuelto · parcial»), qué ve un perfil sin permiso de importes y si se muestra en la lista.
- **D-5 Permisos iniciales** de `devoluciones.registrar` (Propietario/Admin/¿Supervisor?/¿Vendedor?); el catálogo 098 aún no tiene la clave.
- **D-6 ¿Método/referencia?** Propuesta: referencia opcional libre; no usar los métodos activos de cobro (pueden estar inactivos tras devolver).
- **D-7 ADR de fotografía financiera** pendiente ([decisiones](../issue-14/decisiones.md)); F-06 de impuestos abierta.

**Evidencia actual:** ninguna prueba de devoluciones; las pruebas de cobro/abonos existentes (`cobro-abonos`, `abonos-guard`, `cobro`) protegen la línea base. Sin código, migraciones ni BD tocados por este borrador.
