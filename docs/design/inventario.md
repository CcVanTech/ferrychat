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
- Tercera vista **Tarjetas** (solo Inventario): agrupada por día igual que la Lista —encabezado fuera de las tarjetas con etiqueta y conteo, `Hoy · Ayer · fecha larga`— y, debajo de cada día, una cuadrícula responsive de 1/2/3/4 columnas. Se pagina y se corta primero la página (20), luego se agrupa; con orden activo se ordena dentro de cada día y sin él manda «Actualizado» desc. Cada tarjeta es un botón completo —chip de estado arriba a la derecha, nombre a dos líneas, `SKU · unidad`, existencia / mín., precio y «Actualizado» relativo— y una altura mínima de 150px. Pedidos y Movimientos siguen con Lista/Tabla.
- Cajón con ficha (SKU, precio, existencia, mínimo, actualizado), ajuste y trazabilidad paginada (tipo, fecha, delta con color, saldo, motivo).
- Ajuste rediseñado: modos Agregar / Quitar / Fijar existencia, cantidad absoluta, vista previa del saldo, botón que refleja la acción, motivo preseleccionado por modo, nota opcional, ayuda visible y tooltip; nunca deja stock negativo; con `idempotencyKey`.
- Pestaña «Movimientos» (`?vista=movimientos`): mismo armazón que los listados —conmutador Lista/Tabla persistido, búsqueda por artículo, motivo o pedido (debounce 150 ms, `/` y `Esc`), filtro por tipo y por fecha (con «Personalizado»), cabecera fija, scroll solo de las filas y pie siempre al fondo—. El encabezado conserva solo el h1 y las pestañas: las acciones de catálogo (Importar, Exportar catálogo y Agregar artículo) se ocultan, y el único «Exportar» es el de movimientos. Paginación por offset de 20 en el servidor (`q`, `desde` y `hasta` en `GET /api/inventory/movements` y en su CSV); al cambiar búsqueda, tipo o fecha vuelve a la página 1. Excepción de offset documentada en `docs/dev/recetas.md`.
- Trazabilidad del cajón en tabla compacta de una sola línea por fila: fecha corta relativa («Ayer · 16:20», «16 nov · 01:45»), tipo, movimiento con signo, saldo y motivo truncado con `title`. El pie de paginación queda debajo de la tabla (sin superponerse) y la trazabilidad se recarga tras un ajuste.
- Exportación CSV de catálogo (`/api/inventory/export.csv`) y de movimientos (`/api/inventory/movements/export.csv`).
- Importación CSV (`importar-inventario-dialog.tsx`): vista previa y resumen por fila, casilla para actualizar SKUs existentes, respaldo descargable antes de aplicar, límites de 5.000 filas y 1 MB, sin crear movimientos. Solo owner/admin (`canConfigure`): el botón se oculta a los miembros y vista previa y aplicar responden 403; exportar y el respaldo siguen abiertos.
- Estado de stock con el vocabulario «Disponible» (etiqueta y filtro) y chip compartido `Chip`: **Disponible en azul `info`**, Stock bajo en warning/ámbar y Agotado en danger/rojo; el valor interno sigue siendo `normal`.
- El filtro por fecha usa el mismo popover con datepickers de Pedidos: máximo hoy local, «Aplicar»/«Limpiar», Escape y clic fuera.
- Ordenamiento por columnas en `VistaConmutable`: columnas con `orden` opcional, `aria-sort`, iconos, estado en la URL (`?orden=&dir=`, validado), ciclo asc↔desc, orden por defecto el de siempre; en la lista, ordenado dentro de cada día.
- Alta de artículo con formulario en línea (SKU, nombre, unidad, precio, IVA %, existencia inicial, mínimo); 409 → «Ese SKU ya existe.».

## Pendiente o límites conocidos
- Sin probar: paginación del cajón con más de 20 movimientos; modo «Fijar» aplicado en el E2E.
- Revisión visual en modo oscuro y en las densidades.
- Ajustes con varios renglones: sin definir (el alta múltiple ya se cubre con la importación CSV).
- «Conteo físico» es un **motivo** de ajuste (texto libre), no un proceso automático.
- Ordenamiento en el servidor cuando haya paginación (hoy se ordena en el cliente).

## Estados UI
| Estado | Hoy |
|---|---|
| Normal / hover / focus | Hecho (mismas piezas que Pedidos). |
| Disabled | «Ajustar» y «Guardar artículo» con `disabled={saving}`. |
| Cargando | Esqueleto tras ~150 ms en la primera carga: Lista, Tabla y Tarjetas de Artículos y Lista/Tabla de Movimientos (también Contactos, Bandeja y Pipeline). Al cambiar filtro, orden o página se conservan las filas anteriores atenuadas (`aria-busy`, `inert`). |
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
`pnpm typecheck && pnpm lint && pnpm test` y `pnpm e2e pedidos`; recorrido manual en claro/oscuro, 375 px y densidades.
