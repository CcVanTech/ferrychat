# 118 — Plan de evolución (lectura segura y política de borrado)

**Estado:** plan de tramo; no autoriza ejecución, migración, UI ni cambios a 026. Base de código tras merge `8076e7b`; esquema de prueba 0054. [Spec](spec.md) · [Tareas](tasks.md) · [Contrato](../../docs/contratos/privacidad/contrato-v1.md) · [Evidencia](ensayo-borrado.md).

## Constitution Check

- **I Datos primero:** solo datos sintéticos; ninguna base/\.env real; sin secretos ni PII en pruebas o logs. La lectura segura redacta identidad/direcciones/notas/referencias/motivos.
- **II Soberanía:** sin dependencias nuevas; Postgres 16 Docker desechable propio en pruebas; nada de servicios externos.
- **III Multi-tenancy:** todo join de contacto usa `scoped()` y organización; contacto ajeno/ausente no equivale a desvinculación.
- **IV Idempotencia:** la lectura no muta; el ensayo repite actualizaciones y comprueba que no duplica.
- **V Calidad verificable:** typecheck, lint enfocado, unitarias afectadas y Postgres 16 desechable aislado; `resultados-ventas` sin `.env`.
- **VI Specs antes de código:** spec y plan/tasks actualizados; no se crea migración ni se genera 0055.
- **VII Legal pendiente:** D-1/D-3/D-4/D-7/D-9 permanecen abiertas; no se fijan plazos, retención ni base legal.

## Enfoque por capas

1. **Predicado y proyección puros en SQL** (`src/server/orders/historial-comercial.ts`):
   - `pedidoLegibleComercial`: contacto válido de la misma organización **o** pedido cerrado (`entregado`/`cancelado`) con `contact_id IS NULL`.
   - `pedidoLegibleSinJoin`: equivalente para métricas; excluye contacto ajeno/ausente y pedidos abiertos sin contacto.
   - Proyección: conserva importes/líneas/fechas/estado; anula copias de identidad y campos libres; omite `refunds` completos y redacta `payments.reference/voidReason`, canjes y código promo.
   - `pedidoConOrigenDeLaboratorio`: compuerta de precondición para el ejecutor futuro (si el contacto/conversación se borra, la procedencia desaparece).
2. **Lecturas del servidor**:
   - `orders/listado.ts` y `api/orders/route.ts`: LEFT JOIN acotado + filtro de legibilidad en conteos, página y cursor legado; orden/búsqueda con `coalesce` (sin inventar nombre).
   - `orders/detalle.ts`: LEFT JOIN + filtro; proyección segura; acciones de anonimizado deshabilitadas; sin `refunds` completos.
   - `orders/pagos.ts` (saldos), `orders/envios.ts`: LEFT JOIN + filtro; pedidos activos exigen contacto válido.
   - `analytics/pedidos.ts`: `visibleSinLab` conserva exclusión de Laboratorio por contacto/conversación y permite pedidos reales con `contact_id NULL`, excluyendo vínculos corruptos/ajenos.
   - `orders/service.ts`: bloquea confirmar/transicionar/reabrir pedidos sin contacto.
3. **Evaluador y permiso** (`src/server/privacidad/evaluar-borrado.ts`): borrador solo advierte; confirmado/preparando y cobro/devolución pendientes bloquean (incluso cerrados); `puedeSolicitarBorrado` = owner/admin; con política aplicada, owner o perfil comercial Admin, sin personalizados ni excepciones.
4. **Pruebas**:
   - Unitarias: evaluador, permiso, advertencia de borrador, resultados/pedidos, paginación.
   - Postgres aislado (`tests/postgres/ensayo-borrado-privacidad.test.ts`): migra hasta 0054 (55), datos sintéticos con promociones/canjes/autorizaciones y activos; ejecuta SQL real de servicios antes y después de desvincular dentro de transacción con rollback; comprueba filtros/paginación, métricas por moneda/mes, stock/IVA/totales, pagos/devoluciones, bloqueo de activos, idempotencia, ausencia de centinelas, exclusión de Laboratorio y de contacto ajeno, y rollback.
   - `resultados-ventas.test.ts` en Postgres 16 efímero propio sin `.env`.
5. **Documentación:** contrato privacidad, evidencia del ensayo, ficha de rama; ADR 0009 sigue propuesto.

## Riesgos y límites

- Sin migración aditiva, `contact_id` sigue NOT NULL; la prueba simula el cambio dentro de transacción y lo revierte.
- La procedencia de Laboratorio se pierde al borrar contacto+conversación; el ejecutor futuro debe bloquearla antes o exigir marcador (fuera de este tramo).
- Respaldos/instantáneas conservan datos hasta caducar; bajas requieren supresión duradera; reingesta/reenvíos/webhooks pueden revincular; permiso efectivo en rutas, auditoría y confirmación escrita no están cableados.
- No se probaron medios/adjuntos, agenda real, Campañas, SSE, exportaciones ni concurrencia de un ejecutor (no existe).
