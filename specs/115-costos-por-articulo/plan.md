# 115 — Plan

- **Carril:** ciclo completo. Contrato funcional: [C06b](../../docs/contratos/issue-14/contrato-v1.md). Sin cambios en contratos públicos (`/api/bot/*`, webhook, SSE).
- **Constitución:** I (el costo no se filtra a no autorizados; consultas con `scoped()`), III (tenant por `organization_id`), V/IX (pruebas y verificación en vivo), VI (spec antes de código), VII (decisiones abiertas visibles).

## Fases

1. **Modelo:** `inventory_item.cost_minor` nullable con CHECK ≥ 0 y `customer_order_line.unit_cost_minor` nullable con CHECK ≥ 0. Migración generada `0052`.
2. **Dominio puro:** `src/lib/margen.ts` con `calcularMargen` (venta neta = precio×cantidad − descuento; margen = venta neta − costo×cantidad; % solo si venta > 0; aviso de pérdida).
3. **Permisos:** clave `inventario.costos` en el catálogo (módulo `pedidos`, delegable), incluida por defecto en Admin; etiqueta; matriz; recortadores de DTO. Sin política aplicada: `canConfigure`.
4. **Servidor:** costo en alta/PATCH; congelado en `confirmOrder`; DTO de inventario y detalle de pedido filtran el costo según permiso; CSV/importación/movimientos intactos.
5. **UI:** campo de costo en la pestaña Editar (solo autorizado) y bloque de costo/margen con aviso de pérdida en Resumen.
6. **Pruebas:** unitarias (margen, edición, permisos), Postgres aislado (migración 0051→0052, congelado, aislamiento, no fuga) y capturas.

## Riesgo y reversión

Migración aditiva: dos columnas nullable, sin backfill; revertir es dejar de usar el campo (las columnas pueden quedarse) o una migración aditiva posterior. El permiso nuevo no restringe rutas existentes más allá del propio costo.
