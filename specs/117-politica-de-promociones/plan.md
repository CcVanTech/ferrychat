# 117 — Plan de persistencia y flujo transaccional

- **Base:** `9070be3` (incluye `968b9b9`). **Migración:** `0054_politica_promociones` generada con `pnpm db:generate`; solo tablas/columnas/índices/CHECK aditivos, sin backfill de ofertas ni reescritura histórica.
- **Compatibilidad:** `promo_redemption` y el camino 094 de códigos legados permanecen intactos. La política 117 se persiste en `promo_code` (origen, alcance de fijo, límite por cliente, mínimo), tablas hijas de categorías/exclusiones y `promo_award` (un ganador por promoción/pedido/ciclo).
- **Cupos por cliente:** se calculan por relación `customer_order.contact_id` con `promo_award` activos + `promo_redemption` legados activos; no se copia identidad personal en canjes.
- **Transacción:** pedido → familias → filas de promoción (orden determinista) → configuración fiscal → artículos. La política 117 se evalúa con precio/IVA/familia/categoría y costo interno vigentes; los ganadores se escriben una vez por promoción/pedido/ciclo; cancelar/borrador libera una sola vez. Stock/fallo revierte todo.
- **Activación:** camino nuevo cuando hay promociones automáticas o el cupón usa campos nuevos (mínimo, límite por cliente, categorías, exclusiones, fijo por línea). Códigos 094 legados conservan su cálculo y token.
- **Control de acceso:** las APIs internas de promociones siguen bajo `PEDIDOS` y `canConfigure`; no se añade UI nueva ni se exponen costos. Venta bajo costo conocido se bloquea con `promo_requiere_autorizacion` hasta completar aprobación auditada y UI en siguiente tramo.
- **Pruebas:** unitarias 094/117/adaptador; migración limpia y 0053→0054; integración Postgres aislada (ganadores múltiples, cupos, concurrencia, liberación, histórico, IVA/total); `tests/postgres/resultados-ventas.test.ts`.

## Ampliación 24/12/2026 — estado y propuesta de persistencia

- **Tramo 1 (hecho, sin esquema):** endpoint `POST /api/promos/analisis` (paginado, acotado a la organización con `scoped()`, Zod estricto) y aviso por artículo en el diálogo de crear/editar promoción con exclusión/reinclusión individual. Permisos: `promociones.gestionar` + `inventario.costos` (legado owner/admin sin política). Sin costo no se estima ni bloquea; margen cero advierte; estimaciones con supuestos para monto global, cantidades y mínimo.
- **Propuesta de persistencia para el siguiente tramo (NO aplicada; no tocar 0054/schema/journal ni crear 0055 ahora):**
  - Regenerar una sola `0054` aditiva en coordinación con la integración.
  - Autorización de venta normal bajo costo en Inventario: tabla propia por organización/artículo con precio y costo vigentes congelados (o su huella HMAC), motivo, actor, fecha, estado activo/invalidado; invalidar en la misma transacción al cambiar precio o costo; el historial no revive al revertir el valor. Alternativa a evaluar: reutilizar `order_cost_authorization` solo si su contrato admite este alcance sin mezclar autorizaciones de pedido.
  - Autorización por descuento que aumente la pérdida: seguirá ligada al token/huella de cotización vigente; distinguir la autorización previa de Inventario de la autorización del pedido.
  - Permiso nuevo «Autorizar ventas por debajo del costo» (clave propuesta `pedidos.autorizar_bajo_costo` o `ventas.autorizar_bajo_costo` a fijar en catálogo): Propietario siempre; Admin y Supervisor solo concesión explícita; Vendedor y Bodega no por defecto; ningún no propietario lo recibe implícitamente, incluido Admin o perfil personalizado. Revisar superficies de API v1/bot y `permisos-*` antes de conectar.
  - Casos de concurrencia a cubrir: dos autorizaciones simultáneas del mismo artículo, autorización mientras cambia precio/costo, cambio revertido (no revive), y confirmación concurrente con cupo global/cliente.
  - Revalidación de todas las confirmaciones (094 legado, 117 con y sin descuento, venta normal) debe consultar la autorización vigente de Inventario y/o la del pedido en la misma transacción; hoy el flujo actual de pedidos no se anuncia como policy nueva activa.
  - Inventario: costo junto al precio (solo `inventario.costos`), aviso/autorización y filtro «Se venden a pérdida». Esta UI no se toca en el tramo 1.
