# 117 — Plan de persistencia y flujo transaccional

- **Base:** `9070be3` (incluye `968b9b9`). **Migración:** `0054_politica_promociones` generada con `pnpm db:generate`; solo tablas/columnas/índices/CHECK aditivos, sin backfill de ofertas ni reescritura histórica.
- **Compatibilidad:** `promo_redemption` y el camino 094 de códigos legados permanecen intactos. La política 117 se persiste en `promo_code` (origen, alcance de fijo, límite por cliente, mínimo), tablas hijas de categorías/exclusiones y `promo_award` (un ganador por promoción/pedido/ciclo).
- **Cupos por cliente:** se calculan por relación `customer_order.contact_id` con `promo_award` activos + `promo_redemption` legados activos; no se copia identidad personal en canjes.
- **Transacción:** pedido → familias → filas de promoción (orden determinista) → configuración fiscal → artículos. La política 117 se evalúa con precio/IVA/familia/categoría y costo interno vigentes; los ganadores se escriben una vez por promoción/pedido/ciclo; cancelar/borrador libera una sola vez. Stock/fallo revierte todo.
- **Activación:** camino nuevo cuando hay promociones automáticas o el cupón usa campos nuevos (mínimo, límite por cliente, categorías, exclusiones, fijo por línea). Códigos 094 legados conservan su cálculo y token.
- **Control de acceso:** las APIs internas de promociones siguen bajo `PEDIDOS` y `canConfigure`; no se añade UI nueva ni se exponen costos. Venta bajo costo conocido se bloquea con `promo_requiere_autorizacion` hasta completar aprobación auditada y UI en siguiente tramo.
- **Pruebas:** unitarias 094/117/adaptador; migración limpia y 0053→0054; integración Postgres aislada (ganadores múltiples, cupos, concurrencia, liberación, histórico, IVA/total); `tests/postgres/resultados-ventas.test.ts`.
