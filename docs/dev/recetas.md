# Recetas de desarrollo

Decisiones pequeñas y repetibles para listados. Punto de entrada para Pedidos e Inventario: `docs/design/estado.md`. Si dudas entre dos caminos, gana la receta; si la receta no alcanza, abre un ADR.

## Paginación

- **Excepción vigente — movimientos de inventario (`GET /api/inventory/movements`): offset con números de página.** Decisión del dueño: con números de página la persona necesita saltar a cualquiera; keyset no lo permite. Costo asumido: un movimiento nuevo entre dos consultas puede mover una fila de página. Forma: `?pagina=1&limit=20` (tope 100) → `{ items, total, pagina, paginas }`; página pasada del final sirve la última, valor ilegible es 400 (`invalid_query`). Lógica pura en `src/lib/movimientos-pagina.ts`, consulta en `src/server/orders/movimientos.ts` (orden total `(created_at, id)` desc, bajo `scoped()`). Esta excepción no cambia la regla de abajo para el resto de listas; como es una decisión estructural, conviene registrarla en un ADR.
- **Keyset, nunca offset.** Se pagina sobre `(created_at, id)` o `(updated_at, id)`: el segundo campo desempata y el cursor es estable aunque entren filas nuevas. `OFFSET` se degrada con el tamaño y repite o salta filas bajo escritura.
- **Forma de la API:** `{ items, nextCursor }`; `nextCursor` es `null` en la última página. El cursor es opaco (base64url del par) y se valida al leerlo.
- **`limit`** se valida con Zod (`z.coerce.number().int().min(1).max(100).default(50)`); el tope es 100.
- **Un solo helper** en `src/server/http/` (cursor: codificar, decodificar, condición `(col, id) < (…)`), usado por toda ruta que pagine. Siempre bajo `scoped()`.
- **Virtualiza solo con más de ~1000 filas visibles**; antes, es complejidad sin ganancia.
- **Dos formas conviven.** Pedidos e Inventario se cargan completos (`/api/orders`, `/api/inventory`) y `VistaConmutable` corta 20 por página con `cortarPagina` (`src/lib/paginacion-local.ts`). Movimientos pagina en el servidor con offset y le pasa a `VistaConmutable` la prop `servidor={{ total, pagina, paginas, cargando, error, onIr, onReintentar }}`: el armazón no corta localmente y usa el mismo pie. En los tres casos, `PiePaginacion` muestra siempre `N sustantivo · Página X de Y` y esconde solo la navegación cuando hay una página.
- **El pie no se duplica.** Vive en `src/components/lista/pie-paginacion.tsx`; el texto se configura con `sustantivo` y `etiquetaNav`, y quien necesita que quede pegado a un contenedor con scroll pasa `sticky bottom-0` por `className`.

## Filtro por fecha

- El rango se calcula con `rangoDeFiltro(opcion, { ahora, desde, hasta })` de `src/lib/filtro-fechas.ts`: límites de **día local** (inicio 00:00, fin exclusivo del día siguiente). Un personalizado invertido se endereza y un extremo ausente queda infinito.
- En servidor se manda como ISO: `desde` **inclusivo** y `hasta` **exclusivo**; si un extremo es infinito se omite el parámetro. La ruta rechaza `desde >= hasta` con 400 `invalid_query`.
- La preferencia se guarda por pantalla (`leer/guardarFiltroFecha` en `src/lib/pedidos-vista.ts`, clave `ferrychat.<pantalla>.fecha`) y la búsqueda de texto libre viaja al servidor con `q`, escapando `%`, `_` y `\` (`patronIlike` en `src/lib/listado.ts`).
- «Personalizado» abre un popover (`src/components/lista/filtro-fecha.tsx`) con datepickers `Desde`/`Hasta` topados a **hoy local** (`fechaISOHoy`): nada del futuro. El recorte también vive en `rangoDeFiltro`, para que un valor viejo de localStorage o de la API no cuele una fecha futura. Escape y el clic fuera cierran sin aplicar; «Aplicar» emite y «Limpiar» vuelve a «Todas».

## Chips de estado

- `Chip` (`src/components/ui/chip.tsx`): el aspecto del chip de etapa de la Bandeja (punto de 7px + texto), con tonos `neutral | success | warning | danger | info`. `marca` elige punto (por defecto), `icono` (con la prop `icono`, 24 px de alto) o `ninguna`. `puntoColor` pinta un color dinámico (etapa del pipeline) sin cambiar el resto. El estado del pedido se resuelve en `marcaEstadoPedido` y `ChipEstadoPedido` lo envuelve.
- Mapping actual: Pedidos — borrador neutral, confirmado y entregado `success`, preparando `warning`, cancelado `danger`. Inventario — Disponible `info`, Stock bajo `warning`, Agotado `danger`.
- No se migran todavía los `Badge` de Ajustes, Laboratorio o Equipo: el primitivo nuevo queda listo para después.

## Armazón de listado

- `VistaConmutable` es el armazón de alto completo: raíz `flex min-h-0 flex-1 flex-col`, fila superior y barra `shrink-0`, zona de datos `min-h-0 flex-1 overflow-auto` (un solo scroll; nunca anidar otro), `thead` `sticky top-0 z-10 bg-subtle` y pie `shrink-0` al fondo.
- Sin `onAbrir` el listado es de solo lectura: las filas dejan de ser botones y pierden cursor y hover de acción. `seleccionadoId` e `idColumna` son opcionales por el mismo motivo.
- `reinicio` (una cadena con los filtros activos) devuelve el listado a la página 1; con paginación de servidor el hook reinicia su propia página al cambiar su clave.

## Ordenamiento

- **Servidor:** whitelist con `z.enum([...])` de columnas y `dir` (`asc | desc`); el `orderBy` se construye desde un mapa `{ fecha: orders.createdAt, … }`. Jamás el string del cliente dentro de `sql`. Añade siempre `id` como desempate.
- **UI:** el estado vive en la URL (`?orden=<columna>&dir=asc`) para sobrevivir a la recarga y poder compartirse. Está resuelto en `src/lib/orden-listado.ts` (puro, probado) y `useOrdenUrl`; una columna se vuelve ordenable declarando `orden` en `ColumnaVista`.
- **Accesibilidad:** el encabezado ordenable es un `<button>` dentro de `<th aria-sort>`; las columnas sin `orden` no se pueden activar.
- Importes por valor en unidades menores, fechas por instante, texto con `localeCompare("es")` sin distinguir mayúsculas.

## Importaciones masivas

- Patrón: vista previa sin escribir → aplicar → **respaldo descargable del estado anterior guardado antes de aplicar** (`/api/inventory/imports/[id]/backup.csv`). Sin nada que aplicar, no se guarda respaldo. Actualizar filas existentes es opt-in (casilla). Límites de filas y bytes validados en servidor (`src/lib/inventario-csv.ts`).

## Reutilizar un componente

1. Lee su contrato y a todos sus consumidores **antes** de tocarlo (`codedb_callers <nombre>`).
2. Props con tipos exportados; los campos nuevos son opcionales, para no romper a nadie.
3. Sin estado oculto: lo que no viene por props vive en la URL o en un hook documentado.
4. Antes de extraer, escribe la prueba de comportamiento de los consumidores actuales (lógica pura en `src/lib/` con Vitest) y confirma que sigue verde después.

## Verificación

- `pnpm typecheck && pnpm lint && pnpm test`; si toca datos, además el E2E correspondiente (`scripts/e2e-*.mjs`) contra una instancia aislada (Postgres temporal, puerto libre).
- Cubre el camino infeliz: lista vacía, última página, cursor inválido (422, no 500), orden desconocido (se ignora o 422) y `limit` fuera de rango.

## Cuándo va un ADR

Si la decisión es estructural —keyset vs offset, meter TanStack Table o una librería de virtualización, mover filtro y orden al servidor—, va a `docs/adr/` con su alternativa descartada, no enterrada en un PR. No se añaden dependencias nuevas sin ese paso.
