# 118 — Evidencia del ensayo técnico de desvinculación

**Fecha:** 2026-12-23 · **Base:** `459d31f` (`feat/14-privacidad-borrado`) · **Código de ensayo:** `tests/postgres/ensayo-borrado-privacidad.test.ts` (aislado; no es producción). [Spec](spec.md) · [ADR propuesto](../../docs/adr/0009-separar-pedidos-de-identidad.md).

## Reproducción

```bash
pnpm exec vitest run --config tests/postgres/vitest.config.ts \
  tests/postgres/ensayo-borrado-privacidad.test.ts \
  --minWorkers=1 --maxWorkers=1 --testTimeout=120000
```

El ensayo crea su propio `postgres:16-alpine` desechable con nombre aleatorio, base aleatoria, credenciales ficticias, puerto efímero en `127.0.0.1` y datos en `tmpfs` del contenedor. No lee URL de base del entorno ni `.env`; no usa medios, servicios ni servidores externos. En `finally` cierra su conexión y borra solo su contenedor (comprobando antes id y nombre) y la carpeta temporal de migraciones. El esquema se aplica desde `drizzle/` solo hasta `0052` (53 migraciones). Toda variante se ejecuta en una transacción que termina con `ROLLBACK`.

## Resultado observado (una ejecución en verde)

- **PostgreSQL 16.15**, 53 migraciones aplicadas, 2 organizaciones ficticias (A en MXN, B en USD), casos entregado y cancelado con líneas, costo congelado 115, pagos activos y anulados, devolución activa y anulada, movimientos de inventario, eventos de estado/cambio, conversaciones/mensajes, consentimiento y un webhook pendiente en A. B tiene además un pedido en borrador de otro contacto.
- **Totales base comprobados:** B (USD): pedidos 3 (entregado, cancelado y borrador), total 39 800 (subtotal 35 000, IVA 4 800); líneas 3/unidades 4/costo 20 000; pagos 4 (3 activos, activo 28 200, total 28 900); devoluciones 3 (2 activas, activo 5 000, total 5 300); inventario 1 artículo/stock 9/costo 8 000; movimientos 3/delta −2; historial 4 estados y 2 cambios. A (MXN): pedidos 2, total 28 200; líneas 2/unidades 3/costo 20 000; pagos 3 (2 activos); devolución 1 activa (5 000); inventario y movimientos equivalentes.
- **Borrado directo rechazado:** `DELETE FROM contact` sobre A y B devuelve `23503` por `customer_order.contact_id` RESTRICT; las fotografías financieras de ambas organizaciones permanecen idénticas y los contactos siguen existiendo.
- **Bloqueos detectados (sin simular resueltos):** A bloquea por retención por determinar, baja sin continuidad, webhook con datos y reenvío en otro hilo; B bloquea por retención por determinar y fuentes sin revisar (enlaces/historial, chats/medios/reenvíos, eventos/otras copias), aunque su tratamiento financiero se verificó en el ensayo. Ningún resultado es «candidato» ni certificación.
- **Variante DDL experimental (solo en transacción):** `ALTER COLUMN contact_id DROP NOT NULL` y CHECK experimental `contact_id IS NOT NULL OR status IN ('entregado','cancelado')`. Intentar desvincular el borrador devuelve `23514` (CHECK); el pedido abierto conserva su contacto. Se desvinculan los 2 pedidos cerrados de B y se retiran copias de dirección/notas de pedido y referencias/motivos personales de pagos y devoluciones (4 pagos y 3 devoluciones tratados; `reason` de devolución se conserva). Se elimina el contacto B y cascadan su dirección, conversación, mensaje y consentimiento.
- **Lectura y conciliación:** los `INNER JOIN` actuales a `contact` devuelven 0 de los 2 pedidos cerrados desvinculados; `LEFT JOIN`/lectura sin exigir contacto devuelve 2. La fotografía financiera de B antes y después coincide exactamente (mismos importes por moneda, líneas, costo, stock, abonos, devoluciones e historial). A permanece intacta y el contacto/mensaje de tercero de A no se toca. Repetir el tratamiento de B no duplica: segundo `DELETE` afecta 0 filas y los totales siguen iguales.
- **Rollback:** tras la excepción deliberada se confirma `contact_id` NOT NULL otra vez, el CHECK experimental no existe, la fotografía de A y B vuelve a la base, el contacto revertido y las referencias originales siguen ahí.

## Brechas y límites no demostrados

- No es un ejecutor de privacidad ni una anonimización completa: no hay endpoint, UI, migración ni cambio a 026; el DDL experimental no sale de la transacción.
- No se ensayaron archivos de medios en disco/bucket, adjuntos compartidos, citas/agenda reales, Campañas, respaldos/restauración, logs, exportaciones, borradores de navegador ni eventos SSE ya emitidos. Los reenvíos de terceros y payloads de webhook quedan como **rastros no resueltos** (riesgo de identificación/reingesta); detectarlos y bloquear no equivale a eliminarlos. La reingesta posterior y la supresión tras borrar siguen pendientes.
- `order_refund.reason` es NOT NULL y se conserva; si contiene datos personales hará falta una decisión de política. Quedan posibles identificadores indirectos (folios, fechas, combinaciones de líneas, `fotografia_fiscal`, `order_change_event`, `inventory_movement.reason`, auditoría) sin evaluar como anonimización.
- D-1/D-3/D-4/D-7/D-9 siguen abiertas. No se fijó retención, base legal, permisos, plazos, supresión ni mecanismo de restauración; la prueba no autoriza operar sobre datos reales.
