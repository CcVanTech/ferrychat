# 090 — Cobro manual: abonos y saldos

**Carril:** ligero, documentación posterior a la implementación · T2 de la tanda 1 del #14.
Usa `order_payment` y `business_setting.payments` del esquema 086 sin migraciones nuevas.

## Comportamiento

- El total pagado suma solo abonos activos. El saldo no baja de cero; sin abonos queda Pendiente, con abonos parciales queda Abonado y al liquidar queda Pagado. No se cambia el estado operativo al cobrar.
- **Supuesto:** se cobra en Confirmado, Preparando o Entregado. Borrador y Cancelado no admiten abonos nuevos. Solo esos tres estados pueden aparecer en «Con saldo» y en las alertas; el resumen sigue visible en cancelados para conciliar lo registrado.
- Un abono tiene importe entero positivo en unidades menores, método activo, referencia opcional y fecha de pago (ahora si se omite). Los importes que superan el saldo se rechazan sin movimiento.
- Repetir la clave de idempotencia de un pedido devuelve el mismo abono, incluso si luego se anuló; cambiar la forma de pago o el estado posterior no cambia ese resultado. Abonar, anular y revertir toman el mismo bloqueo del pedido. Cada cambio del abono y su evento del hilo se guardan en la misma transacción.
- **PROV-01:** no se puede volver a borrador con abonos activos, tampoco reabriendo un cancelado. Cancelar advierte cuánto se registró; no devuelve dinero.
- **PROV-02:** solo dueño o administrador anula, con motivo obligatorio. Se conserva la fila anulada y se recalcula el saldo incluso en cancelados.
- El hilo muestra el folio y la acción, sin importe, método, referencia ni motivo. Ajustes › Pagos configura los medios activos y datos de transferencia. Sin fila: Efectivo, Transferencia, Tarjeta y Otro activos.
- Pedido, Entrega y Cobro se recorren con flechas. El folio y pie no se desplazan. La alerta en el contacto identifica cada folio y abre directamente Cobro; el menú cuenta pedidos, no suma dinero entre monedas.

## API interna, con `PEDIDOS=on`

| Operación | Resultado |
|---|---|
| `POST /api/orders/:id/payments` | Recibe `amountMinor`, `method`, opcionales `reference`, `paidAt` (ISO con zona) y `idempotencyKey` o cabecera `Idempotency-Key`. Devuelve `201` nuevo o `200` repetido. `409 supera_saldo` o `estado_sin_cobro`; `422` en datos inválidos o método inactivo. |
| `POST /api/orders/:id/payments/:paymentId/void` | Recibe `reason`. `403` sin permiso; `409 abono_anulado` si ya se anuló. |
| `GET /api/orders?conSaldo=true` | Filtra antes de paginar. Detalle y listado incluyen `order.cobro` y cada fila incluye `cobro`, respectivamente. |
| `GET /api/orders/pending-balances` | Lista folio, contacto y saldo. `contactId` limita la alerta; `countOnly=1` solo calcula el contador. |
| `PATCH /api/orders/:id/status` | `409 abonos_activos` al revertir; al cancelar devuelve `abonadoAlCancelarMinor` leído bajo bloqueo. |
| `GET` / `PUT /api/settings/payments` | Lee los ajustes y guarda solo `payments` (no modifica empresa ni impresión). Solo dueño o administrador. |

No incluye devoluciones, recordatorios, descuentos, permisos configurables ni pasarela.
