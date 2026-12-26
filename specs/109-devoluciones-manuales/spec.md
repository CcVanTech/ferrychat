# 109 — Devoluciones manuales (C05)

**Carril:** ciclo completo (modelo de datos y API interna) · **Issue #14, paso 2.4** · **Fecha:** 2026-12-23 · **Base:** `f502565` (`feat/issue-14-tanda-1`). **Estado:** etapa 1 (motor puro) y etapa 2 (persistencia, servicio, API, DTO, UI, eventos y auditoría) implementadas y verificadas en copia aislada temporal; cambios devueltos al checkout con detección de tabla ausente para la demo 3100 (sin 0048).

Comportamiento, decisiones aprobadas y criterios C05-01…C05-13: [contrato funcional v1](../../docs/contratos/devoluciones/contrato-v1.md). Ficha: [devoluciones](../../docs/contratos/issue-14/ramas/devoluciones.md). Contrato técnico: [contracts/devoluciones.md](contracts/devoluciones.md).

## Problema

Al cancelar un pedido con abonos activos el CRM solo avisa «la devolución se hace por fuera» y devuelve `abonadoAlCancelarMinor`; no queda registro de cuánto dinero se devolvió realmente, cuándo, quién, por qué medio ni con qué motivo. El negocio necesita registrar devoluciones manuales parciales o totales, corregirlas sin destruir auditoría y evitar que un abono anulado deje «devuelto» por encima de lo abonado.

## Historias

1. **P5 · Registrar una devolución parcial.** Como dueño o administrador, en un pedido cancelado con 50 abonados registro una devolución de 20 y veo «Devolución parcial», 20 devueltos y 30 por devolver; el abono de 50 sigue activo y el cobro no cambia.
2. **P5 · Cerrar la devolución total.** Devuelvo los 30 restantes, el estado pasa a «Devuelto» y cualquier intento posterior se rechaza sin efectos; un intento de 31 cuando quedan 30 también se rechaza.
3. **P5 · Corregir sin borrar.** Anulo una devolución con motivo; la fila queda marcada como anulada, el total y el estado se recalculan y el reintento idempotente no duplica el evento.
4. **P5 · Proteger los abonos.** Si una devolución activa impide anular un abono sin dejar activos por debajo de lo devuelto, la anulación del abono se rechaza; si cabe, funciona como hoy.
5. **P10 · Permisos iniciales acotados.** Solo dueño/admin registran o anulan; el resto recibe 403 sin efectos; recursos de otra organización responden 404.

## Requisitos observables

- **RF-01 · Alcance:** solo pedidos `cancelado` con abonos activos admiten devoluciones; borrador, confirmado, preparando y entregado no. No cambia `customer_order.status` ni se añade estado operativo `devuelto`.
- **RF-02 · Registro:** cada devolución guarda importe entero positivo en unidades menores, fecha del hecho, actor de sesión, motivo obligatorio, método corto y referencia opcional; nunca toca `order_payment`, `inventory_item.stock` ni `inventory_movement`, ni ejecuta transferencias.
- **RF-03 · Totales/estado derivado:** `0 ≤ devuelto activo ≤ abonado activo`; `porDevolverMinor = abonado activo − devuelto activo`; estados `sin_devolucion`, `devolucion_pendiente`, `devolucion_parcial`, `devuelto` calculados, nunca columnas; solo hay obligación en cancelado con abonos activos.
- **RF-04 · Tope y exceso:** una devolución con importe mayor al restante se rechaza `409 supera_por_devolver` sin efectos; si ya no queda nada, `409 devuelto`; fuera de alcance, `409 estado_sin_devolucion`.
- **RF-05 · Idempotencia de altas:** misma clave por pedido con mismos datos (importe, método, motivo, referencia normalizada) devuelve la original `200 created:false`; otros datos con la misma clave → `409 clave_reutilizada`; sin clave es alta nueva; la repetición no duplica total ni evento.
- **RF-06 · Anulación auditada:** una devolución no se edita ni se borra; se anula con motivo obligatorio conservando la fila (`voided_at`, `voided_by`, `void_reason`, `void_idempotency_key`), emite `devolucion_anulada` y recalcula estado/total. Misma clave + mismo motivo repite; misma clave + otro motivo → `clave_reutilizada`; ya anulada sin clave coincidente → `devolucion_anulada`.
- **RF-07 · Proteger `anularAbono`:** dentro del mismo bloqueo del pedido, si `abonado activo − abono < devuelto activo` se rechaza `409 devolucion_activa`; en caso contrario la anulación de abono sigue como hoy. Anular devoluciones recalcula y puede habilitar la anulación de abonos.
- **RF-08 · Concurrencia:** dos altas simultáneas de 20 con 30 restantes dejan solo una y la otra recibe `409`; altas, anulaciones, abonos y transiciones de estado se serializan con el bloqueo del pedido; un rechazo no deja efectos.
- **RF-09 · Validación:** importes exactos en minor (enteros seguros positivos; parser de texto de dos decimales como abonos), fecha no futura ni anterior al pedido más allá de 5 min de tolerancia, método `[a-z0-9_]{1,40}` (no exige método activo de cobro), motivo 1–300, referencia ≤200; 422 en datos inválidos.
- **RF-10 · Permisos y aislamiento:** owner/admin vía `canConfigure` en esta etapa (provisional; luego claves de permiso); sin sesión 401, sin permiso 403, recurso ajeno o `PEDIDOS` apagado 404; toda consulta de dominio por `scoped()` y `organization_id` NOT NULL.
- **RF-11 · Auditoría y hilo:** `order_change_event.kind` aditivo `devolucion_registrada`/`devolucion_anulada`; el hilo solo muestra folio y acción, nunca importe, método, referencia ni motivo; auditoría `devolucion.registrar`/`devolucion.anular` sin importes, motivos, referencias ni PII.
- **RF-12 · Registro manual, sin efecto financiero automático:** devolver no cambia totales, impuestos, descuentos, cobro ni cupos de promociones; no notifica al cliente ni abre mensajería.

## Casos límite

Pedido cancelado sin abonos; abono único anulado; devolución parcial seguida de anulación y nueva devolución; dos devoluciones concurrentes que juntas superan el restante; reintento con la misma clave tras anular la devolución; clave de anulación repetida en otra devolución del mismo pedido; fechas en el borde de la tolerancia de 5 min; importes en minor pequeños (50 = 0.50, no 50 pesos); filas con importes inválidos o anuladas en datos de lectura; devolución de un pedido de otra organización; ruta con `PEDIDOS` apagado; rol `member`; pedido entregado (terminal, no cancelable ni devolvible).

## Éxito

C05-01…C05-13 verificados: motor puro y unitarias en etapa 1; etapa 2 con Postgres aislado (concurrencia, idempotencia, invariante), rutas HTTP y E2E con mocks; sin tocar `order_payment`, `inventory_movement` ni stock; gates `typecheck`, `lint`, `test`, `build` en verde; instalación nueva y actualización con migración aditiva.

## No se hace

Borrar o editar devoluciones; borrar abonos o tocar `order_payment`; devolución de pedidos entregados o reingreso automático de stock; transferencias, pasarela, conciliación, notas crédito/factura; recálculo fiscal/histórico (F-06/D-7); notificaciones al cliente; cambios de estados operativos o cupos de promociones; ampliación de permisos o cableado general de 2.1 en esta feature.

## Supuestos y decisiones

D-1 solo cancelados, D-2 sin stock automático, D-3 solo anulación auditada, D-5 owner/admin con `canConfigure` provisional, D-6 método/referencia/fecha/actor: **aprobadas** y reflejadas en el [contrato](../../docs/contratos/devoluciones/contrato-v1.md). D-4 textos/visibilidad final por perfil y D-7 ADR de fotografía financiera/F-06: **abiertas**; no bloquean el registro manual, sí el pulido de UI y cualquier recálculo fiscal futuro. Depende de 2.1 (permisos/auditoría hoy parciales), cierre de T3 y `PEDIDOS=on`.

## Verificación etapa 2 (local, copia aislada)

- Migración aditiva `0048_next_gabe_jones.sql` generada por Drizzle; probada sobre PostgreSQL 16 efímero con migraciones `0000…0048`, y actualización `0047 → 0048` con pedido/abono previos conservados.
- `tests/postgres/devoluciones.test.ts` en verde: 50−20=30, 31 rechazado, total devuelto, idempotencia de alta (misma clave, datos distintos, simultánea, tras anular), concurrencia, anulación auditada con recálculo, guarda de `anularAbono`, permisos/aislamiento, DTO sin notas/referencias/actores para no autorizados, `PEDIDOS` apagado, eventos y auditoría sin PII/importes, stock/abonos/totales intactos. Regresión de suites `cobro`, `seguimiento-cobro`, `pedidos-paginacion`, `panel-pedidos` en verde tanto con 0048 como en una BD con 0047 sin `order_refund` (demo 3100 segura).
- `src/server/orders/devoluciones.ts`, rutas `/api/orders/:id/refunds*`, DTOs de detalle/lista, integración real en `CobroPedido` y resumen en Pedidos, eventos de hilo y auditoría implementados en la copia aislada y devueltos al checkout; las lecturas de consumidores detectan `to_regclass('public.order_refund')` para no romper con 0048 sin aplicar.
- Límites: E2E UI con navegador/arnés pendiente de ejecución; D-4/D-7 abiertas; permisos iniciales owner/admin por `canConfigure` (sin claves nuevas en catálogo 098); sin commit/stage/push.
