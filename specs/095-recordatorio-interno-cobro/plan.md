# 095 — Plan

## Puerta constitucional previa

Dato org-first dentro de `customer_order` (ya tiene `organization_id`), todas
las consultas con `scoped()`, entrada externa validada con Zod, sin
integraciones, secretos, dependencias ni contrato público nuevos. Migración
aditiva independiente de la bandera. La verificación exige pruebas de
interfaz y error en vivo además de tipos, lint, tests y build (Principios V,
VI y IX).

## Diseño

- **Una sola columna:** `customer_order.payment_follow_up_date` (`date`,
  nullable, modo `string`). No hay tabla nueva ni estado de pago duplicado: la
  elegibilidad y el saldo salen de `admiteCobro`, `resumenDeCobro` y
  `totalAbonado` existentes.
- **Reglas puras centralizadas** en `src/lib/seguimiento-cobro.ts`:
  `seguimientoCobroElegible(estado, cobro)`, `cobroPorRevisar(orden, hoy)` y
  `seguimientoCobroSchema` (Zod estricto, fecha real `AAAA-MM-DD` o `null`).
  El distintivo usa la constante `ETIQUETA_COBRO_POR_REVISAR = "Cobro por revisar"`.
  La comparación de hoy es lexicográfica sobre fechas `AAAA-MM-DD` válidas:
  `paymentFollowUpDate <= hoy` (hoy inclusive), con `hoy` tomado del reloj
  local del navegador igual que 087 y el filtro de fechas.
- **Servicio transaccional** `src/server/orders/seguimiento-cobro.ts`:
  `fijarSeguimientoCobro` toma el pedido con `FOR NO KEY UPDATE` (el mismo
  bloqueo que `registrarAbono`/`anularAbono`), lee el total abonado activo con
  `totalAbonado`, calcula `resumenDeCobro` y exige elegibilidad antes de
  escribir. Una carrera con un abono que liquida el pedido deja un resultado
  consistente: o la fecha se fijó antes de pagar (se conserva oculta) o el
  pago llegó primero y la petición responde `409 no_elegible`. No se escribe
  `order_change_event` para no añadir mensajes al hilo.
- **Ruta interna** `PATCH /api/orders/[id]/payment-follow-up` con `withAuth`,
  bandera `PEDIDOS` (404 si apagada), cotejo de parámetros y body Zod,
  mapeo de `not_found`/`no_elegible` a `404`/`409`, y devuelve el detalle
  actualizado (mismo patrón que abonos/estado).
- **UI:** la sección «Seguimiento de cobro» vive dentro de `CobroPedido` y
  solo se dibuja si `seguimientoCobroElegible` es verdadero. En
  `orders-client.tsx`, `PagoEnLista` añade el chip «Cobro por revisar» cuando
  «Con saldo» está activo y `cobroPorRevisar` es verdadero; folio, enlace al
  detalle y pestaña Cobro siguen intactos. Solo tokens de `globals.css`,
  español y botones de al menos 44 px.
- **Migración provisional:** generada con `pnpm db:generate --name=seguimiento_cobro`
  desde la base exacta `0ab475f`. El número resultante es `0041` y puede
  coincidir con `0041_familias_recursivas` de la rama aislada de Familias;
  cada worktree tiene su propio `drizzle/meta/_journal.json` y snapshot. **Al
  integrar** (después de Familias/T3) no se copia ni mueve la migración a
  mano: se regenera migración + journal + snapshot sobre la rama integrada
  para que encadene con las migraciones ya presentes. No se intenta reservar
  un hueco no soportado.

## Pruebas

- Unitarias: `tests/unit/seguimiento-cobro.test.ts` (schema, elegibilidad,
  hoy inclusive, fuera de elegibilidad, fecha inválida, etiqueta).
- Postgres: `tests/postgres/seguimiento-cobro.test.ts` con la suite
  `seguimiento` de `pnpm test:pedidos:postgres`: fijar/cambiar/quitar,
  pasada/hoy/futura, rechazo en borrador/cancelado/pagado, liquidar y anular
  un abono conservando la fecha, cancelar y reabrir, aislamiento por
  organización, miembro permitido, bandera apagada y carrera con un abono.
- E2E: guion `tests/e2e/us-seguimiento-cobro.md` y arnés
  `scripts/e2e-seguimiento-cobro.mjs` (Playwright, datos con sufijo por
  corrida) sobre una instancia desechable con mocks.
- Verificación en vivo en una demo aislada de Orca con puertos y base
  exclusivos (sin tocar los puertos prohibidos del entorno), navegador Orca,
  migración sobre una base con datos previos (si es viable), y
  `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` en el worktree
  aislado.

## Puerta constitucional posterior al diseño

Todos los datos y escrituras pasan por `organization_id` + `scoped()`;
ninguna columna de otro tenant es alcanzable. La bandera apaga la ruta con
404. La migración solo añade una columna nullable y no reescribe filas. No se
tocan contratos públicos, mensajes, WhatsApp ni Bandeja. Queda para revisión
humana la limitación documentada de zona horaria del navegador y la nota de
regeneración de la migración al integrar.
