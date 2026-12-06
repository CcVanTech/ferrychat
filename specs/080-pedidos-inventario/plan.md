# Plan — Inventario y pedidos manuales

## Defaults aprobados

- `PEDIDOS=on`, apagado por defecto; migración aplicada siempre y superficies
  API/UI en 404 cuando está apagado.
- Una ubicación, cantidades enteras, moneda de la marca y unidades menores.
- IVA opcional explícito como tasa en puntos base, redondeado a unidad menor
  por renglón; snapshot del catálogo y total al confirmar.

## Diseño

- Fuente canónica: tablas independientes para artículos, pedidos, renglones,
  movimientos de inventario e historial de estado. Guardar SKU/nombre/unidad/
  precio/IVA como snapshot en renglones, para que cambios del catálogo no
  alteren pedidos históricos.
- Pedido identificado con prefijo estable `ord_`; sus relaciones con
  conversación/contacto se guardan con `organization_id`.
- Confirmación, descuento y movimientos ocurren en una transacción con bloqueo
  del pedido y `UPDATE` condicional `stock >= cantidad`. Idempotencia por
  restricción única organización/clave de movimiento.
- Cancelación pre-entrega revierte solo movimientos de confirmación existentes,
  dentro de una transacción y bajo una clave única de reversa.
- Sin dirección reutilizable: campos de entrega solo en pedido.
- Interfaces consumen los mismos DTO/endpoint de pedido para Bandeja, Pipeline
  y Pedidos; no replicar estado en `lead`.
- Migración aditiva generada desde Drizzle; revisar SQL generado y mantener
  snapshots/journal.

## Decisión — ID corto de pedido

- El ID de pedido es `ord_` + 8 caracteres de base32 Crockford en mayúsculas
  (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`, sin I, L, O, U): 12 caracteres. Se
  genera con `newOrderId()` en `src/lib/db/ids.ts` (nanoid `customAlphabet`),
  sin cambiar el resto de IDs ni el prefijo `ord_`.
- El ID se dicta y se teclea a mano; por eso la creación en
  `src/server/orders/service.ts` reintenta la transacción ante una colisión de
  unicidad de PostgreSQL (hasta 5 intentos) y falla con un error explícito si
  se agotan. La búsqueda por ID en `GET /api/orders/[id]` tolera minúsculas y
  las confusiones `o`/`0` e `i`/`l`/`1` mediante `normalizeOrderId()`
  (`src/lib/pedidos.ts`), pero primero prueba la coincidencia exacta.
- Los IDs existentes (formato anterior, 20 caracteres) siguen válidos y no se
  migran ni reescriben: la búsqueda exacta los encuentra, y el índice de
  unicidad de la llave primaria no cambia.

## Secuencia

1. Añadir esquema Drizzle y generar migración.
2. Implementar dominio transaccional en `src/server/orders/` y pruebas de
   concurrencia/idempotencia/scoping.
3. API autenticada y validación Zod con bandera.
4. UI de inventario e historial/ajustes.
5. Crear borrador desde Bandeja; mostrar pedido compartido en Pipeline.
6. Pantalla Pedidos y transiciones: confirmar → preparando → entregado; cancelar
   antes de entrega con reversa.
7. E2E feliz/infeliz y gates completos.

## Riesgos

- Confirmación con bloqueo inadecuado puede causar sobreventa; requiere probar
  contra PostgreSQL, no solo mocks.
- Una política impositiva ambigua puede cambiar totales históricos; snapshot de
  tasa/base/impuesto evita recalcular.
- Aislar la relación conversación/contacto con constraint compuesto es preferible
  a confiar en IDs recibidos por el navegador.
