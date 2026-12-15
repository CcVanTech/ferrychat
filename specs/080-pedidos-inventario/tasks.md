# Tareas — Inventario y pedidos manuales

## Hecho en este corte

- [x] Defaults del piloto: `PEDIDOS=on`, apagado por defecto/404, una
  ubicación, cantidades enteras, moneda local y unidades menores.
- [x] Esquema Drizzle, índices org-first y migración aditiva generada.
- [x] Servicio de alta de artículo, ajuste de stock, borrador, confirmación
  atómica/idempotente, snapshot de precios/IVA, preparación, entrega y
  cancelación con reversa.
- [x] API autenticada con Zod y bandera de 404.
- [x] Listados iniciales de inventario/pedidos; navegación Trabajo y Ctrl+K.
- [x] Prueba Postgres aislada para competencia de stock, rollback, repetición,
  cancelación, entrega y scoping.
- [x] Historial de transiciones humanas en la misma transacción del cambio.

## Completado en este cierre

- [x] UI de alta/edición del catálogo, ajuste manual e historial visible
  (`InventoryClient`: alta, ajuste idempotente con motivo e historial de
  movimientos).
- [x] Crear borrador desde Bandeja (sección «Pedidos» del panel de contacto:
  renglones, cantidades, dirección solo en el pedido) y mostrar el mismo ID en
  el detalle de Pipeline (`LeadDrawer` enlaza a `/orders?pedido=`).
- [x] Detalle de pedido/renglones y botones humanos para cambiar estado
  (confirmar → preparando → entregado → cancelar con feedback).
- [x] Control de pedido en un solo lugar: `ContactPanel`; se retiró la prop
  `pedidos` duplicada del `Composer`.
- [x] Detalle de Pedidos declara `conversationId` y el endpoint lo devuelve.
- [x] Typecheck desbloqueado con `isCurrency` en `pipeline-client.tsx`.
- [x] Prueba Postgres aislada verificada contra un contenedor temporal
  (concurrencia, idempotencia, rollback, cancelación, entrega, scoping).
- [x] Gates: `pnpm typecheck`, `pnpm lint`, `pnpm test` (1730) y `pnpm build`
  en verde.

## Pedidos y Contactos (sin contrato ni esquema nuevos)

- [x] Pedidos: «Nuevo pedido» (encabezado y vacío) → elegir/buscar o registrar
  cliente en línea (reglas del alta manual) → mismo formulario de la Bandeja,
  sin conversación; al guardar se refresca la lista y se abre el borrador.
- [x] Pedidos: el cajón de detalle usa el detalle editable de la Bandeja (sin
  cabecera/pie duplicados; hash `#pedido=`, filtros y regreso intactos).
- [x] Contactos (solo `PEDIDOS=on`): panel lateral Detalles / Pedidos y
  «Nuevo pedido» con el contacto preseleccionado; sin conversación.
- [x] Moneda: la del negocio (viaja en `GET /api/orders`), nunca una fija.

## Pendiente

- [ ] E2E de navegador feliz/infeliz contra una instancia aislada con Postgres
  temporal: no se ejecutó en este cierre para no tocar la instancia del usuario
  ni chocar con otra edición concurrente del worktree; el camino vertical queda
  cubierto por la prueba Postgres aislada y los gates.
