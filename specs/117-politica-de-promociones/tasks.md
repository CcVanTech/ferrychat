# 117 — Tareas

- [x] Motor puro y adaptador 094/117 (`promos-politica.ts`, `politica-promociones.ts`) con pruebas unitarias.
- [x] Esquema aditivo `0054` generado con `pnpm db:generate`, revisión de SQL/snapshot/journal y sin backfill de ofertas.
- [ ] Servicios de administración de nuevas opciones y UI de configuración automática/manual (campos API aceptados; UI pendiente).
- [x] Persistencia de configuración manual/automática en `promo_code`/tablas hijas y evaluación 117 en vista previa/confirmación cuando aplica.
- [x] Canje por ganador en `promo_award`, sin dobles canjes por índices únicos, liberación única al cancelar/volver a borrador e histórico combinado.
- [x] Costo leído internamente para la señal de autorización; bloqueo de confirmación bajo costo (`promo_requiere_autorizacion`) a falta de flujo auditado de aprobación/UI.
- [ ] Contrato/UI de autorización por costo (aprobación owner/admin sobre cotización vigente, auditoría y copia histórica) y UI multi-ganador.
- [ ] Pruebas de integración ampliadas de concurrencia por cupo/cliente y E2E; ejecutar al cierre del flujo completo cuando exista UI.

- [x] Ampliación 24/12/2026 · Tramo 1: análisis de costo previo en el diálogo de promoción (endpoint paginado `/api/promos/analisis`, doble permiso, scoped, Zod, avisos estimados y exclusión/reinclusión individual).
- [x] Tramo 2: permiso «Autorizar ventas por debajo del costo» (Propietario siempre; Admin/Supervisor solo concesión explícita; Vendedor/Bodega no por defecto; ningún no propietario implícito; sin acceso ampliado v1/MCP/bot).
- [x] Tramo 2: autorización única de precio normal con motivo vinculada a precio+costo, invalidación al cambiar y no revivir al revertir (API/servidor); [ ] UI Inventario y filtro «Se venden a pérdida».
- [x] Tramo 2: descuento que aumente la pérdida exige nueva autorización; revalidación de confirmaciones 094, 117 y venta normal en la transacción.
- [x] Tramo 2: una sola `0054` aditiva regenerada con `price_cost_authorization`; [ ] ejecutar pruebas PostgreSQL de concurrencia/permisos/invalidación y revisar API v1/bot antes de integrar.
