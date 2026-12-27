# 090 — Cobro manual: abonos y saldos

**Carril:** ligero, documentación posterior a la implementación · T2 de la tanda 1 del #14.
Usa `order_payment` y `business_setting.payments` del esquema 086 sin migraciones nuevas.

## Comportamiento

- El total pagado suma solo abonos activos. El saldo no baja de cero; sin abonos queda Pendiente, con abonos parciales queda Abonado y al liquidar queda Pagado. No se cambia el estado operativo al cobrar.
- **Supuesto:** se cobra en Confirmado, Preparando o Entregado. Borrador y Cancelado no admiten abonos nuevos. Solo esos tres estados pueden aparecer en «Con saldo» y en las alertas; el resumen sigue visible en cancelados para conciliar lo registrado.
- Un abono tiene importe entero positivo en unidades menores, método activo, referencia opcional y fecha de pago (ahora si se omite). La fecha no puede ser futura ni anterior a la creación del pedido, ambas con 5 minutos de tolerancia de reloj (el reloj de la base y el de la app no coinciden al milisegundo): `422 invalid_body` si es futura, `422 fecha_invalida` si es anterior. Los importes que superan el saldo se rechazan sin movimiento.
- Repetir la clave de idempotencia de un pedido con los mismos datos (importe, forma de pago y referencia normalizada) devuelve el mismo abono, incluso si luego se anuló; cambiar la forma de pago activa o el estado posterior no cambia ese resultado. Con la misma clave y datos distintos responde `409 clave_reutilizada` y no cambia nada (como Stripe). Abonar, anular y revertir toman el mismo bloqueo del pedido. Cada cambio del abono y su evento del hilo se guardan en la misma transacción.
- **PROV-01:** no se puede volver a borrador con abonos activos, tampoco reabriendo un cancelado. Cancelar advierte cuánto se registró; no devuelve dinero. Consecuencia intencional: cancelar un pedido con abonos ya **no ofrece «Deshacer»** (los pedidos sin abonos sí lo conservan); en la pestaña Cobro, con abonos activos, «Volver a borrador» se ve deshabilitado con la pista «Anula los abonos para volver a borrador».
- **PROV-02:** solo dueño o administrador anula, con motivo obligatorio. Se conserva la fila anulada y se recalcula el saldo incluso en cancelados.
- El hilo muestra el folio y la acción, sin importe, método, referencia ni motivo. Ajustes › Pagos configura los medios activos y datos de transferencia. Sin fila: Efectivo, Transferencia, Tarjeta y Otro activos; el valor por defecto compartido de 086 pasó a esos cuatro métodos (las organizaciones que ya guardaron otros los conservan). Una fila inválida (p. ej. claves repetidas) vuelve al valor por defecto en vez de dar 500 en los detalles. **Los datos de transferencia aún no los usa nadie al cobrar**: se guardan y la pantalla lo avisa; mostrarlos en el pedido o en mensajes queda aplazado.
- **Lista de Pedidos:** «Pago y saldo» solo aparece en Confirmado, Preparando y Entregado; un borrador no muestra nada y un cancelado con abonos activos dice «Cancelado · $X registrados». La lista y el detalle usan el mismo folio `PED-…`.
- **Pestaña Cobro:** si no se puede abonar muestra la causa en texto (borrador, cancelado, pagado, sin formas de pago activas) y el pie conserva la acción principal del estado (p. ej. «Confirmar pedido» en un borrador). Los botones de Cobro y del diálogo miden al menos 44 px.
- Pedido, Entrega y Cobro se recorren con flechas. El folio y pie no se desplazan. La alerta en el contacto identifica cada folio y abre directamente Cobro (igual en la Bandeja y en Contactos › Pedidos); con saldos pendientes la pestaña Pedidos no abre sola el pedido en curso, para que la alerta se vea; el menú cuenta pedidos, no suma dinero entre monedas.

## API interna, con `PEDIDOS=on`

| Operación | Resultado |
|---|---|
| `POST /api/orders/:id/payments` | Recibe `amountMinor`, `method`, opcionales `reference`, `paidAt` (ISO con zona) y `idempotencyKey` o cabecera `Idempotency-Key`. Devuelve `201` nuevo o `200` repetido. `409 supera_saldo`, `estado_sin_cobro` o `clave_reutilizada`; `422` en datos inválidos, fecha inválida o método inactivo. |
| `POST /api/orders/:id/payments/:paymentId/void` | Recibe `reason`. `403` sin permiso; `409 abono_anulado` si ya se anuló. |
| `GET /api/orders?conSaldo=true` | Filtra antes de paginar. Detalle y listado incluyen `order.cobro` y cada fila incluye `cobro`, respectivamente. |
| `GET /api/orders/pending-balances` | Lista folio, contacto y saldo, con tope de 200 (`hasMore: true` si hay más). `contactId` limita la alerta; `countOnly=1` solo calcula el contador (sin tope). |
| `PATCH /api/orders/:id/status` | `409 abonos_activos` al revertir; al cancelar devuelve `abonadoAlCancelarMinor` leído bajo bloqueo. |
| `GET` / `PUT /api/settings/payments` | Lee los ajustes y guarda solo `payments` (no modifica empresa ni impresión). Solo dueño o administrador. |

No incluye devoluciones, recordatorios, descuentos, permisos configurables ni pasarela.

## Invariante de datos

«La suma de abonos activos no supera el total del pedido» no la fuerza la base: la sostiene el bloqueo del pedido (`FOR NO KEY UPDATE`) en `registrarAbono`/`anularAbono`. Solo `src/server/orders/pagos.ts` escribe `order_payment`; `tests/unit/abonos-guard.test.ts` escanea `src/` y falla si otro archivo lo hace.

## Enmienda — permiso efectivo al anular

Con la política aplicada manda `abonos.anular` (ruta, detalle y botón). Las
devoluciones exigen además rol dueño o administrador.
