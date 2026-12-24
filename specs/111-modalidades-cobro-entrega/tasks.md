# Tareas · C08–C09

- [x] Preparar reglas tipadas, revalidación y selectores sin montarlos.
- [x] Probar política, privacidad y abono posterior a vista previa, con y sin pago completo.
- [x] Tras 0049: revisar pendientes de producto/098, generar migración aditiva (`0050_busy_alex_wilder.sql`) y comprobar instalación desde cero y upgrade `0049→0050` en PostgreSQL 16 desechable.
- [x] Conectar Ajustes › Pagos (`canConfigure`), creación y edición de pedido, validación de despacho bajo bloqueo en `cambiarEnvios` y aviso interno derivado al responsable.
- [ ] Probar API y UI vivas con mocks y navegador: lote con bloqueo, abono concurrente, otra organización, cambio de responsable, retiro y legado. (Cubierto en HTTP/servicio con PostgreSQL desechable; falta el guion E2E con app viva y Playwright.)
- [ ] Solo tras aprobar PROV-03: revalidar y emitir documento de contraentrega; probar invalidación y no divulgación en HTML/JSON/impresión.

## Verificación de la etapa 2 (23/12/2026)

- `pnpm typecheck`, `pnpm lint` y `PEDIDOS=on pnpm build`: sin errores.
- Vitest completo con `--maxWorkers=2 --minWorkers=1`: 280 archivos, 3087 pruebas pasadas, 23 omitidas.
- PostgreSQL 16-alpine desechable en `127.0.0.1` (puerto aleatorio, sin `.env` real):
  - migración desde cero (`0000`→`0050`);
  - `0049→0050` con organización, contacto, pedido confirmado, evento, abono/ajustes previos intactos y columnas nuevas en `NULL`;
  - `tests/postgres/cobro-entrega.test.ts` 6/6 (ajuste con `canConfigure`/Zod/aislamiento, copia al crear y PATCH bloqueado tras despacho, despacho bloqueado/permitido tras abonar, crédito/contraentrega/legado, abono y despacho simultáneos, aviso interno y aislamiento);
  - `tests/postgres/envios.test.ts` 10/10 y `tests/postgres/cobro.test.ts` 15/15;
  - `scripts/test-cobro-entrega-postgres.ts`: 100 → abono 40 → previa inválida → 60, anulación y aislamiento.
- No se ejecutó el E2E vivo con navegador; PROV-03 permanece activo.
