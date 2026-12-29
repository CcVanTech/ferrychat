# 115 — Modelo de datos

## `inventory_item.cost_minor`

- `bigint` en modo number, **nullable**. `NULL` = sin costo registrado; `0` = costo cero conocido.
- Unidades menores enteras (`Number.MAX_SAFE_INTEGER` como tope de entrada), moneda del negocio, sin impuesto.
- `CHECK (cost_minor IS NULL OR cost_minor >= 0)`.
- Sin `organization_id` propio: la fila ya lo lleva y toda consulta va con `scoped()`.

## `customer_order_line.unit_cost_minor`

- `bigint` en modo number, **nullable**. Copia del `cost_minor` del artículo en el instante de confirmar; `NULL` si entonces no había costo.
- `CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0)`.
- Al reconfirmar (borrador → confirmado) se sobrescribe con el costo vigente. Pedidos previos quedan en `NULL`: no se rellena historial.

## Migración

`drizzle/0052_*.sql`, generada con `pnpm db:generate`, aditiva: agrega las dos columnas y sus CHECK. No modifica datos existentes.
