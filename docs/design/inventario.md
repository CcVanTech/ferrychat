# Hoja de diseño — Inventario (`/inventory`, detrás de `PEDIDOS=on`)

> Proceso: leer esta hoja y solo los archivos listados; no reexplorar el repo. Plantilla: `_plantilla.md`.

## Objetivo
Mantener el catálogo y las existencias, con ajustes trazables, para que confirmar pedidos descuente stock real.

## 3 acciones principales
1. Encontrar un artículo (SKU o nombre; filtro por estado de stock).
2. Ajustar existencia con motivo y revisar su trazabilidad.
3. Dar de alta un artículo.

## Aprobado (implementado en código)
- Búsqueda por SKU o nombre (debounce 150 ms, `/` y `Esc` como en Pedidos), filtro por estado de stock («Todo el stock», Disponible, Stock bajo, Agotado) y contador «n de total».
- Lista agrupada por fecha de actualización, etiqueta fuera y filas en tarjeta (hora, nombre + SKU · unidad, existencia / mín., estado, precio).
- Tabla: SKU / Producto / Existencia / Mínimo / Estado / Precio / Actualizado.
- Cajón con ficha (SKU, precio, existencia, mínimo, actualizado), ajuste y trazabilidad paginada (tipo, fecha, delta con color, saldo, motivo).
- Ajuste rediseñado: modos Agregar / Quitar / Fijar existencia, cantidad absoluta, vista previa del saldo, botón que refleja la acción, motivo preseleccionado por modo, nota opcional, ayuda visible y tooltip; nunca deja stock negativo; con `idempotencyKey`.
- Pestaña «Movimientos» (`?vista=movimientos`): paginación por números de página (20 por página), pie pegajoso con total y navegación, filtro por tipo y reinicio a la página 1 al filtrar. Excepción de offset documentada en `docs/dev/recetas.md`.
- Exportación CSV de catálogo (`/api/inventory/export.csv`) y de movimientos (`/api/inventory/movements/export.csv`).
- Importación CSV (`importar-inventario-dialog.tsx`): vista previa y resumen por fila, casilla para actualizar SKUs existentes, respaldo descargable antes de aplicar, límites de 5.000 filas y 1 MB, sin crear movimientos.
- Estado de stock con el vocabulario «Disponible» (etiqueta y filtro); el valor interno sigue siendo `normal`.
- Ordenamiento por columnas en `VistaConmutable`: columnas con `orden` opcional, `aria-sort`, iconos, estado en la URL (`?orden=&dir=`, validado), ciclo asc↔desc, orden por defecto el de siempre; en la lista, ordenado dentro de cada día.
- Alta de artículo con formulario en línea (SKU, nombre, unidad, precio, IVA %, existencia inicial, mínimo); 409 → «Ese SKU ya existe.».

## Pendiente o límites conocidos
- Sin probar: botón «Página anterior»; paginación del cajón con más de 20 movimientos; modo «Fijar» aplicado en el E2E.
- La pestaña Movimientos no tiene búsqueda (no existe).
- Revisión visual en modo oscuro y en las densidades.
- Ajustes con varios renglones: sin definir (el alta múltiple ya se cubre con la importación CSV).
- «Conteo físico» es un **motivo** de ajuste (texto libre), no un proceso automático.
- Ordenamiento en el servidor cuando haya paginación (hoy se ordena en el cliente).

## Estados UI
| Estado | Hoy |
|---|---|
| Normal / hover / focus | Hecho (mismas piezas que Pedidos). |
| Disabled | «Ajustar» y «Guardar artículo» con `disabled={saving}`. |
| Cargando | Texto «Cargando inventario…» / «Cargando movimientos…». **Falta skeleton.** |
| Vacío | `EmptyState` «Todavía no hay artículos» + «Agregar artículo». |
| Sin resultados | `EmptyState` + «Limpiar búsqueda». |
| Error | Línea `role="status"` (carga, 409 de SKU, ajuste bajo cero). **Falta error de carga con «Reintentar».** |

## Tema, densidad, móvil
Solo tokens; color de delta con `text-success-text` / `text-danger-text`. `--hueco`: la lista usa `gap-2` fijo (*por confirmar* si debe seguir `--hueco`). Móvil 375 px: formulario de alta en una columna (`sm:grid-cols-2`), SKU con `break-all` en el cajón, filas truncan.

## Archivos implicados
- `src/components/inventory/inventory-client.tsx`
- `src/components/lista/{vista-conmutable,barra-listado,cajon-detalle}.tsx`
- `src/lib/{inventario,listado,pedidos-fechas,pedidos-vista}.ts`
- `src/app/(app)/inventory/`, `src/app/api/inventory/`, `src/server/orders/`
- `tests/unit/inventario-stock.test.ts`, `specs/080-pedidos-inventario/spec.md`

## Cómo se verifica
`pnpm typecheck && pnpm lint && pnpm test` y `pnpm test:e2e:pedidos`; recorrido manual en claro/oscuro, 375 px y densidades.
