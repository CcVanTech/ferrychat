# 095 — Tareas

- [x] Declarar spec/plan/tareas (carril completo) y `payment_follow_up_date` en el esquema.
- [x] Generar la migración aditiva con Drizzle desde `0ab475f` (`0044_happy_nemesis.sql`, regenerada al integrar sobre la primera tanda) y revisar SQL/journal/snapshot; documentar la nota de integración.
- [x] Implementar reglas puras `src/lib/seguimiento-cobro.ts`, servicio `src/server/orders/seguimiento-cobro.ts` y ruta `PATCH /api/orders/[id]/payment-follow-up`.
- [x] Implementar «Seguimiento de cobro» en la pestaña Cobro y el distintivo «Cobro por revisar» en Pedidos → Con saldo conservando folio y acceso.
- [x] Añadir pruebas unitarias, de Postgres (suite `seguimiento`) y guion/arnés E2E.
- [x] Ejecutar `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build` en el worktree aislado.
- [x] Verificar en vivo en demo Orca aislada (fecha pasada/hoy/futura, abono parcial, quitar/reprogramar, liquidar/cancelar, anular abono, permisos y bandera) y migración preservando datos si es viable.
- [x] Probar la migración sobre una base con datos previos (0040 + pedido/abono insertados → la migración conserva filas y columna `NULL`; en la tanda, `0044`) y anotar límites.

## Nota de integración de la migración

Se generó originalmente desde `0ab475f` como `0041_seguimiento_cobro.sql` +
`drizzle/meta/0041_snapshot.json`. Al integrar en la primera tanda, después de
`0041_familias_recursivas`, `0042_steep_aqueduct` y `0043_illegal_maggott`, se
regeneró con `pnpm db:generate` como `drizzle/0044_happy_nemesis.sql`,
`drizzle/meta/0044_snapshot.json` y la entrada `0044_happy_nemesis` del
`_journal.json`. El SQL resultante es idéntico al original
(`ALTER TABLE "customer_order" ADD COLUMN "payment_follow_up_date" date;`). No
se copiaron ni movieron archivos a mano; no hay reserva de huecos soportada.
