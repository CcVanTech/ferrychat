# 095 — Recordatorio interno de cobro (fecha de seguimiento)

**Carril:** ciclo completo (dato persistente nuevo y migración aditiva).

## Problema

Quien lleva los pedidos manuales necesita marcar un pedido con saldo para
revisarlo un día concreto, sin depender de su memoria ni crear una pantalla de
cobros aparte. Desde **Pedidos → Cobro** se fija, cambia o quita esa fecha; en
**Pedidos → Con saldo** el pedido se identifica como **«Cobro por revisar»**
cuando llega el día.

## Comportamiento observable

- **Quién:** cualquier operador autenticado de la organización que ya puede
  editar pedidos (hoy, cualquier miembro; sin roles nuevos). El servidor exige
  sesión, organización y la bandera `PEDIDOS=on`; un pedido de otra
  organización responde `404` y sin la bandera toda la superficie responde
  `404`.
- **Elegibilidad:** solo pedidos en **Confirmado, Preparando o Entregado** con
  **saldo positivo** (`saldoMinor > 0`), las mismas condiciones que «Con
  saldo» y los abonos. No hay un filtro de cobros nuevo. Borrador, cancelado,
  pagado o cualquier pedido sin saldo no admite fijar, cambiar ni quitar la
  fecha (`409 no_elegible`) y no la muestra.
- **Fecha:** es una fecha civil `AAAA-MM-DD` sin hora ni zona, opcional
  (`null` = sin seguimiento). Se admiten fechas pasadas, de hoy y futuras; una
  fecha inexistente (`2026-02-30`) o con otra forma responde `422 invalid_body`.
- **Cobro:** cuando el pedido es elegible, la pestaña **Cobro** muestra la
  sección «Seguimiento de cobro» con la fecha guardada y permite escribir una
  fecha («Guardar fecha») o quitarla («Quitar fecha»). El estado se actualiza
  con la respuesta del servidor, sin recargar. Si el pedido deja de ser
  elegible (se paga, se cancela o pasa a borrador), la sección desaparece y
  no se ofrece edición.
- **Lista Pedidos → Con saldo:** cuando el pedido es elegible y su fecha de
  seguimiento es **hoy o anterior**, la fila muestra el distintivo **«Cobro por
  revisar»** junto al estado de pago y el saldo, sin quitar el folio `PED-…`
  ni el acceso al detalle y a su pestaña Cobro. Una fecha futura no lo marca;
  el día exacto sí (hoy inclusive). Sin «Con saldo» activo el distintivo no se
  pinta.
- **Pagar o cancelar:** un pedido pagado o cancelado deja de mostrar el
  seguimiento y deja de marcarse «Cobro por revisar». La fecha guardada **no se
  borra automáticamente**: se conserva hasta que se quite a mano. Si el pedido
  vuelve a ser elegible (por ejemplo, al **anular un abono** y recuperar
  saldo), la fecha conservada vuelve a mostrarse y a marcar si ya llegó, y
  puede editarse o quitarse de nuevo. Mientras es inelegible no se puede
  modificar ni quitar (`409 no_elegible`).
- **Sin efectos laterales:** no crea notificaciones, trabajos programados,
  mensajes, eventos del hilo de la conversación, avisos en Bandeja, WhatsApp
  ni recordatorios automáticos. No cobra, no devuelve dinero, no crea formas
  de pago, no suma saldos ni convierte monedas: lee el saldo con
  `resumenDeCobro` y los abonos activos existentes.

## Fecha del negocio y limitación

La fecha de seguimiento se guarda como fecha civil (`AAAA-MM-DD`) y no
depende del invariante UTC de la base. El día de «hoy» con el que se compara
la fecha sale del **reloj local del navegador** de quien mira la pantalla,
igual que «Hoy»/«Mañana» de Entrega (087) y los filtros de fecha del listado.
**Limitación documentada:** si quienes operan están en zonas horarias
distintas, el distintivo «Cobro por revisar» puede cambiar de un equipo a otro
alrededor de la medianoche; este dominio no guarda una zona horaria de negocio
(la de Agenda es propia de citas y no se reutiliza). El servidor solo valida
que la fecha exista; no decide «hoy».

## Datos y migración

- Nueva columna nullable `customer_order.payment_follow_up_date` (`date`), con
  migración aditiva generada con Drizzle desde la base `0ab475f`
  (`0044_happy_nemesis.sql`, regenerada al integrar; ver el plan para la nota
  integración). Las instalaciones existentes conservan sus pedidos con la
  columna en `NULL`.
- El campo viaja en el DTO de `GET /api/orders`, `GET /api/orders/:id` y las
  respuestas de acción como `order.paymentFollowUpDate` (`string | null`).
- Solo `src/server/orders/seguimiento-cobro.ts` escribe la columna; el resto
  de ediciones del pedido no la toca.

## API interna (con `PEDIDOS=on`)

| Operación | Resultado |
|---|---|
| `PATCH /api/orders/:id/payment-follow-up` | Body estricto `{ paymentFollowUpDate: "AAAA-MM-DD" \| null }`. `200` con `{ orderId, changed, paymentFollowUpDate, detalle }`; `404 not_found`; `409 no_elegible` si el estado o el saldo no lo permiten; `422 invalid_path` o `invalid_body`; `404` con la bandera apagada; `401` sin sesión. |

No es contrato público (solo la UI interna la consume). Cualquier miembro de
la organización puede usarla; no hay permiso nuevo.

## Fuera de alcance

Notificaciones, jobs, recordatorios automáticos, mensajería/WhatsApp/Bandeja,
eventos nuevos en el hilo, pagos o devoluciones reales, pasarelas, roles nuevos,
filtros de cobro nuevos, conversión de monedas, duplicar el cálculo de saldos
o editar la fecha en estados inelegibles.

## Criterios de aceptación

1. En un Confirmado con saldo, dejar fecha pasada, hoy o futura funciona; la
   fecha se ve en Cobro y en la API; en Con saldo solo marca «Cobro por
   revisar» cuando la fecha es hoy o anterior.
2. Cambiar la fecha a futura quita el distintivo; quitarla lo quita y deja
   `paymentFollowUpDate: null`.
3. Borrador, cancelado y pagado rechazan fijar/cambiar/quitar con `409` y no
   muestran seguimiento. Un abono que liquida oculta el seguimiento; anularlo
   lo devuelve si la fecha sigue guardada.
4. La lista conserva folio y acceso al cobro; los botones de Cobro miden al
   menos 44 px.
5. Con `PEDIDOS` apagado y desde otra organización no se lee ni escribe nada
   (`404`); sin sesión `401`.
6. La migración es aditiva y preserva pedidos existentes; las pruebas unitarias,
   de Postgres, el guion E2E y los cuatro gates pasan.
