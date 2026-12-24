# 112 — Skeletons en la primera carga de las listas

**Feature Branch**: `feat/14-skeletons`

**Status**: Implementada (pruebas y capturas locales).

**Carril**: ligero (Principio VI). Solo interfaz: sin API, permisos, tablas ni migración.

## Problema

Las pantallas de listado mostraban solo un texto («Cargando pedidos…») o un
estado vacío mientras llegaba la primera página, y al cambiar de filtro o de
página la lista se vaciaba y el contador pasaba por «0 de 0» durante ~280 ms.

## Comportamiento

1. **Primitivo** `src/components/ui/skeleton.tsx`: `Skeleton` (decorativo,
   `aria-hidden`, `animate-pulse` con `motion-reduce:animate-none`, color de
   token) y `SkeletonRegion` (un solo `role="status"` con texto `sr-only` para
   lector de pantalla). `useDiferido` retrasa el esqueleto 150 ms para no
   destellar en respuestas rápidas.
2. **Solo en la primera carga**: Pedidos y Envíos (Lista/Tabla y Tarjetas/Tabla),
   Inventario (Lista, Tabla y Tarjetas), Movimientos (Lista/Tabla), Contactos,
   Bandeja (lista de chats, hilo de mensajes y panel de pedidos),
   Pipeline (columnas) y el cajón de detalle de pedido. El esqueleto tiene la
   forma y el alto de la vista real. Ajustes y formularios no cambian.
3. **Al cambiar filtro, orden o página**: `useListaPaginada` y
   `useListaPaginadaInventario` conservan los datos anteriores y exponen
   `obsoleto`; `VistaConmutable` (y Envíos) los muestran atenuados con
   `aria-busy` e `inert`, así no se puede interactuar con filas que no son del
   filtro nuevo. El contador conserva el valor anterior hasta que llega la
   respuesta y no pasa por «0 de 0».
4. **Error y vacío** siguen siendo estados propios (no se confunden con
   cargando): tras la carga fallida se muestra el error o el estado vacío, no
   el esqueleto.

## Archivos

- `src/components/ui/skeleton.tsx`, `src/components/lista/esqueletos.tsx`
- `src/components/lista/vista-conmutable.tsx`, `src/components/orders/{orders-client,envios-tab,use-lista-paginada}.ts(x)`
- `src/components/inventory/{inventory-client,movimientos,use-lista-paginada-inventario}.ts(x)`
- `src/components/inbox/{inbox-client,conversation-list,panel-pedidos,panel-pedidos-lista,panel-pedidos-detalle}.tsx`
- `src/components/contacts/contacts-client.tsx`, `src/components/pipeline/pipeline-client.tsx`
- `tests/unit/skeleton-listas.test.ts`

## Pruebas

`pnpm typecheck && pnpm lint && pnpm test && pnpm build`; E2E con
`pnpm e2e pedidos envios inventario-reposicion entrega --aislado --paralelo=3`.
