# Traspaso — Pedidos e Inventario (spec 080)

> Regla de trabajo: leer este archivo más la hoja de la pantalla (`pedidos.md` o `inventario.md`). No reexplorar el repositorio.

## Implementado (en el árbol de trabajo, sin commit)
- Pedidos e Inventario con lista agrupada / tabla, búsqueda, filtro, cajón de detalle y deep links (ver las hojas).
- Piezas compartidas en `src/components/lista/`.
- API, servidor, migraciones 0033–0034 y pruebas unitarias asociadas.
- Ordenamiento por columnas con estado en la URL; foco de retorno del cajón; vocabulario «Disponible».
- Pedidos: reabrir cancelados, aviso «Deshacer» y diálogo propio. Inventario: ajuste rediseñado, pestaña Movimientos paginada, exportación e importación CSV (detalle en las hojas). Migración 0035 además de 0033–0034.

## Datos de demo (seed)
- `pnpm seed --cliente ferreteria --reset` siembra 11 artículos con existencia inicial, **30 movimientos** (11 altas, 5 ajustes manuales y 14 de pedidos) en 5 categorías, 7 pedidos ligados a los chats de la demo (borrador, 2 confirmados, 2 preparando, entregado y cancelado, con sus movimientos) y deja la moneda en MXN. El historial de `CAB-12-100` incluye alta, compras a proveedor, merma, devolución y su pedido cancelado.
- Los pedidos cuelgan de la conversación del contacto; el cancelado conserva su movimiento de cancelación para probar «Reabrir como borrador».
- Sin `--reset`, el seed limpia solo los datos de esta demo (contactos, sus pedidos y el catálogo demo); si un pedido ajeno usa un SKU demo, falla con un mensaje claro.
- `pnpm db:reset` también borra inventario, pedidos y sus movimientos (orden de FK con `restrict`).
- Guardarraíles sin BD: `tests/unit/seed-demo.test.ts` (SKUs, contactos, totales del hilo y existencia suficiente).

## Verificado
- `pnpm typecheck` y `pnpm lint` limpios; `pnpm test`: 156 archivos, 1833 pruebas.
- E2E de pedidos: 120/120 en dos corridas sobre una instancia aislada.
- App revisada en `:3301` con la base del `:55432`.
- **Pendiente de revisar:** vista visual en móvil y tablet, modo oscuro y densidades.

## Pendiente
Ver «Pendiente o límites conocidos» en `pedidos.md` e `inventario.md` (descarte a los 10 s del «Deshacer», «Página anterior», paginación del cajón, «Fijar» en el E2E, skeleton y error de red, paginación y orden en servidor de Pedidos).

## Mapa de archivos
- UI: `src/components/{orders,inventory,lista}/`, `src/app/(app)/{orders,inventory}/`
- Lógica pura: `src/lib/{pedidos,inventario,listado,pedidos-fechas,pedidos-vista}.ts`
- Servidor/API: `src/server/orders/`, `src/app/api/{orders,inventory}/`
- Demo: `src/server/seed/demo.ts` (catálogo y pedidos), `tests/unit/seed-demo.test.ts`
- Spec y guion: `specs/080-pedidos-inventario/`, `tests/e2e/us-pedidos.md`, `scripts/e2e-pedidos.mjs`
- Diseño: `docs/design/`

## Correr en local
- Docker en `:3300` con imagen vieja (no refleja los cambios actuales).
- `pnpm dev` en `:3301` con `PEDIDOS=on`, contra Postgres en el puerto `55432` (ajustar `DATABASE_URL`).

## Verificación
`pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm e2e pedidos` · `ORDERS_TEST_DATABASE_URL=… pnpm test:pedidos:postgres` (`--suite=orders|movimientos|import|all`)
