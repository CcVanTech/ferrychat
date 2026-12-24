# 117 — Tareas

- [x] Motor puro y adaptador 094/117 (`promos-politica.ts`, `politica-promociones.ts`) con pruebas unitarias.
- [x] Esquema aditivo `0054` generado con `pnpm db:generate`, revisión de SQL/snapshot/journal y sin backfill de ofertas.
- [ ] Servicios de administración de nuevas opciones y UI de configuración automática/manual (campos API aceptados; UI pendiente).
- [x] Persistencia de configuración manual/automática en `promo_code`/tablas hijas y evaluación 117 en vista previa/confirmación cuando aplica.
- [x] Canje por ganador en `promo_award`, sin dobles canjes por índices únicos, liberación única al cancelar/volver a borrador e histórico combinado.
- [x] Costo leído internamente para la señal de autorización; bloqueo de confirmación bajo costo (`promo_requiere_autorizacion`) a falta de flujo auditado de aprobación/UI.
- [ ] Contrato/UI de autorización por costo (aprobación owner/admin sobre cotización vigente, auditoría y copia histórica) y UI multi-ganador.
- [ ] Pruebas de integración ampliadas de concurrencia por cupo/cliente y E2E; ejecutar al cierre del flujo completo cuando exista UI.
