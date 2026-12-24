# Feature Specification: Resultados calcula ventas y cobros desde Pedidos

**Feature Branch**: `feat/14-resultados-ventas`
**Created**: 2026-12-23
**Status**: Implementada
**Carril**: ligero (sin migraciones; solo lecturas de tablas existentes).

## Contexto

Resultados medía el dinero desde el embudo de leads («Dinero ganado», monto del
lead). El negocio necesita saber cuánto **vendió**, **cobró**, **queda por
cobrar** y **está por devolver** según los pedidos reales, sin confundir una
venta de noviembre con una cancelación de diciembre.

## Reglas aprobadas

1. **Vendido del periodo = Confirmado − Cancelado**, cada uno en su fecha.
   - Confirmado: `totalMinor` de pedidos con `confirmedAt` en el periodo
     (estado `confirmado`, `preparando`, `entregado` o `cancelado`). Incluye
     los que se cancelaron después. Un borrador nunca cuenta, aunque conserve
     `confirmedAt` y totales tras reabrirse.
   - Cancelado: `totalMinor` de pedidos **hoy cancelados** que estuvieron
     confirmados (`confirmedAt` no nulo), por la fecha de su último
     `order_status_event` con `to_status = 'cancelado'`.
   - Un borrador cancelado no cuenta en ningún lado.
   - Un mes pasado no cambia por una cancelación posterior. Vendido puede ser
     negativo y se muestra con su signo.
2. Un pedido cancelado que estuvo confirmado y no tiene evento de cancelación
   no cuenta ni como venta ni como cancelación. Se devuelve
   `canceladosSinEvento` y la UI muestra una nota breve solo si es mayor que 0.
3. Un pedido reabierto y vuelto a confirmar cuenta una sola vez, en su última
   confirmación (`confirmedAt` se actualiza al confirmar).
4. **Cobrado del periodo = abonos vigentes − devoluciones vigentes**, cada uno
   por su propia fecha (`paid_at`), aunque el pedido esté cancelado. Se excluyen
   anulados (`voided_at` no nulo). Se suman en consultas separadas para no
   duplicar filas. Las devoluciones bajan Cobrado, nunca Vendido.
5. **Por cobrar hoy**: saldo actual de pedidos con la misma regla que Pedidos
   (`pedidoConSaldo` + `sumaDeAbonos`, estados con cobro y abonos activos).
   **Por devolver hoy**: pendiente actual de devolución en cancelados con abonos,
   calculado con `resumenDeDevolucion`; la tarjeta solo aparece si es > 0.
   Ninguno depende del periodo y llevan «hoy» en la etiqueta.
6. Cada moneda se calcula y devuelve por separado; jamás se suman monedas
   distintas. Todo por organización con `scoped()`, en la zona horaria y los
   instantes del periodo de Resultados (`start` inclusivo, `end` exclusivo), y
   sin conversaciones `is_test`.
7. Con `PEDIDOS` apagado, Resultados queda exactamente como hoy. Sin permiso
   `pedidos.ver` (el mismo `permite(session, "pedidos.ver")` que usan Pipeline,
   Bandeja y Contactos), la API devuelve `pedidos: null` y no consulta Pedidos.

## DTO y API

`GET /api/analytics/sales` añade de forma aditiva `pedidos`:
`PedidosBlockDto | null` con `monedas: PedidosMonedaDto[]` (moneda del negocio
primero) y `canceladosSinEvento`. Cada moneda trae `vendidoMinor`,
`confirmadoMinor`, `canceladoMinor`, `canceladoAntesMinor`, `cobradoMinor`,
`recibidoMinor`, `devueltoMinor`, `porCobrarMinor` y `porDevolverMinor`.

## UI

Dentro de Resultados se conservan los KPI actuales (Dinero ganado, Tratos
ganados, Prospectos nuevos, Tasa de cierre), la gráfica seleccionable y el
calendario. Se añade una sección **Pedidos y cobros** con tarjetas Vendido,
Cobrado, Por cobrar hoy y, si aplica, Por devolver hoy. Bajo Vendido:
«Confirmado $X · Cancelado $Y» (solo si hay cancelaciones) y, si parte se
confirmó antes del periodo, «$Z de meses anteriores» en un mes natural o
«$Z de antes del periodo» en cualquier otro rango. Bajo Cobrado: «Recibido $X ·
Devuelto $Y» (solo si hay devoluciones). No se toca ninguna cifra para ver sus
pedidos en esta entrega.

## Fuera de alcance

- No cambia Pedidos, sus permisos ni su esquema.
- No hay migraciones.
- No se hace clicable el desglose ni se listan los pedidos que lo componen.
