# 134 — Saldo pendiente a la vista

**Carril ligero.** Quien atiende ve quién debe sin abrir el panel del contacto.

- Lista de chats y tarjeta del Pipeline: «Debe $75.00».
- Conversación: franja «Pedido X con saldo pendiente: $75.00» (o «N pedidos»).
  «Registrar abono» abre ese pedido en Cobro; con varios, se elige en la lista.
  Sin `abonos.registrar` no hay botón.
- Se actualiza al registrar, anular, devolver o cancelar en la misma pantalla,
  al volver a la pestaña y cada minuto. Si la lectura falla se avisa y no se
  muestra ningún importe.
- Nada en conversaciones de prueba. Monedas distintas no se suman.

**Cálculo:** la regla de Pedidos (`pedidoConSaldo` y `resumenDeCobro`), en una
sola consulta por lote (`pedidosConSaldoPorContacto`) que también alimenta el
saldo del directorio. Se lee por `GET /api/orders/pending-balances?porContacto=1`
(ruta interna): exige `pedidos.ver` en el servidor y con `PEDIDOS` apagado da 404.

**Puerta constitucional:** sin migraciones ni terceros; consulta con `scoped()`.
No cambian `/api/bot/*`, el despacho ni la API v1.

**Verificación:** `tests/unit/saldos-directorio*.test.ts`
(la de Postgres usa `SALDOS_TEST_DATABASE_URL`) y
[guion en vivo](../../tests/e2e/us-saldo-a-la-vista.md).
