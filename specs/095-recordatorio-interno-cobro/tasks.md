# 095 — Tareas

- [x] Declarar spec/plan/tareas (carril completo) y `payment_follow_up_date` en el esquema.
- [x] Generar la migración aditiva con Drizzle desde `0ab475f` (`0041_seguimiento_cobro.sql`) y revisar SQL/journal/snapshot; documentar la nota de integración.
- [x] Implementar reglas puras `src/lib/seguimiento-cobro.ts`, servicio `src/server/orders/seguimiento-cobro.ts` y ruta `PATCH /api/orders/[id]/payment-follow-up`.
- [x] Implementar «Seguimiento de cobro» en la pestaña Cobro y el distintivo «Cobro por revisar» en Pedidos → Con saldo conservando folio y acceso.
- [x] Añadir pruebas unitarias, de Postgres (suite `seguimiento`) y guion/arnés E2E.
- [x] Ejecutar `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build` en el worktree aislado.
- [x] Verificar en vivo en demo Orca aislada (fecha pasada/hoy/futura, abono parcial, quitar/reprogramar, liquidar/cancelar, anular abono, permisos y bandera) y migración preservando datos si es viable.
- [x] Probar la migración sobre una base con datos previos (0040 + pedido/abono insertados → 0041 conserva filas y columna `NULL`) y anotar límites.

## Nota de integración de la migración

`drizzle/0041_seguimiento_cobro.sql`, `drizzle/meta/0041_snapshot.json` y la
entrada `0041_seguimiento_cobro` de `_journal.json` se generaron desde
`0ab475f` en un worktree aislado y pueden compartir el número `0041` con
`0041_familias_recursivas` (u otra migración de una rama paralela). Al
integrar, **regenerar** migración + snapshot + journal sobre la rama integrada
(con un número encadenado) en vez de copiar o mover archivos a mano; no hay
reserva de huecos soportada.
