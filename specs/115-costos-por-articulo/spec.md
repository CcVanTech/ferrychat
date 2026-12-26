# 115 — Costo unitario y margen por artículo

**Carril:** ciclo completo (modelo de datos + permiso nuevo) · **Base:** `a41d6ca` (merge de `feat/14-consentimiento`) · **Issue #14, paso 3.2:** [C06b](../../docs/contratos/issue-14/contrato-v1.md).

## Problema

El dueño no puede registrar cuánto le cuesta cada artículo ni ver si una venta deja margen. Mostrar costos a quien no tiene permiso sería una fuga; sin costo no debe inventarse rentabilidad.

## Comportamiento observable

- El propietario, o quien tenga el permiso explícito `inventario.costos`, registra en la ficha del artículo un **costo unitario opcional** en unidades menores enteras, en la moneda del negocio y sin impuesto. `NULL` = «Sin costo registrado» y es distinto de `0`.
- En la ficha se ve «Sin costo registrado» cuando no hay costo; con costo se ve el importe y el **margen bruto estimado** = precio sin impuesto (con descuento aplicado si lo hay) − costo, en importe y porcentaje. Si es negativo se avisa «Se vende a pérdida». Si la venta neta es cero no se muestra porcentaje.
- Al **confirmar** un pedido se congela el costo unitario vigente en cada línea. Cambiar el costo después no altera pedidos confirmados. Volver a borrador y reconfirmar toma el costo vigente en ese momento. Los pedidos existentes quedan con costo `NULL` (sin relleno histórico).
- **Quién ve el costo:** propietario y quien tenga `inventario.costos`. Sin política aplicada, solo `owner` y `admin` (`canConfigure`). `Admin` lo incluye por defecto; `Vendedor`, `Supervisor` y `Bodega` no; es delegable a perfiles personalizados. El costo nunca viaja a quien no puede verlo en listado/detalle de inventario, pedidos, exportación CSV, movimientos, API v1, MCP, `/api/bot/*` ni SSE.
- Importar CSV sin columna de costo no borra el costo existente. Esta entrega no añade costo a la importación ni a la exportación CSV.

## Criterios de éxito

- **CE-01** Migración aditiva `0052` generada con `pnpm db:generate`; desde cero y `0051 → 0052` con datos previos intactos.
- **CE-02** Módulo puro de margen probado: sin costo no calcula, base 0, costo 0, enteros seguros y pérdida.
- **CE-03** Pruebas de Postgres: congelado al confirmar, reconfirmar, aislamiento entre organizaciones y que Vendedor/Bodega no reciben costo.
- **CE-04** Ficha de artículo con campo de costo y margen a 1440 y 390 px, tokens del tema y controles de 44 px en móvil.

## Fuera de alcance

Margen en Resultados, costos por proveedor o lote, costo promedio, otra moneda, promociones y cambios en precios, impuestos, abonos o stock.

## Decisiones abiertas (conservadoras)

- Tratamiento contable de impuestos recuperables, costo por moneda y valoración de inventario: no se modelan; se guarda el costo indicado tal cual, sin impuesto.
- Sin autorización por pérdida todavía (PROV-02/098): esta entrega solo avisa. No sustituye ofertas ni bloquea confirmaciones.
- Importación/exportación CSV quedan sin costo hasta definir su contrato.
