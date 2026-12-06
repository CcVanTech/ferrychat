# Recetas de desarrollo

Decisiones pequeñas y repetibles para listados. Punto de entrada para Pedidos e Inventario: `docs/design/estado.md`. Si dudas entre dos caminos, gana la receta; si la receta no alcanza, abre un ADR.

## Paginación

- **Excepción vigente — movimientos de inventario (`GET /api/inventory/movements`): offset con números de página.** Decisión del dueño: con números de página la persona necesita saltar a cualquiera; keyset no lo permite. Costo asumido: un movimiento nuevo entre dos consultas puede mover una fila de página. Forma: `?pagina=1&limit=20` (tope 100) → `{ items, total, pagina, paginas }`; página pasada del final sirve la última, valor ilegible es 400 (`invalid_query`). Lógica pura en `src/lib/movimientos-pagina.ts`, consulta en `src/server/orders/movimientos.ts` (orden total `(created_at, id)` desc, bajo `scoped()`). Esta excepción no cambia la regla de abajo para el resto de listas; como es una decisión estructural, conviene registrarla en un ADR.
- **Keyset, nunca offset.** Se pagina sobre `(created_at, id)` o `(updated_at, id)`: el segundo campo desempata y el cursor es estable aunque entren filas nuevas. `OFFSET` se degrada con el tamaño y repite o salta filas bajo escritura.
- **Forma de la API:** `{ items, nextCursor }`; `nextCursor` es `null` en la última página. El cursor es opaco (base64url del par) y se valida al leerlo.
- **`limit`** se valida con Zod (`z.coerce.number().int().min(1).max(100).default(50)`); el tope es 100.
- **Un solo helper** en `src/server/http/` (cursor: codificar, decodificar, condición `(col, id) < (…)`), usado por toda ruta que pagine. Siempre bajo `scoped()`.
- **Virtualiza solo con más de ~1000 filas visibles**; antes, es complejidad sin ganancia.
- **Hoy** las listas de Pedidos e Inventario se cargan completas en el cliente (`/api/orders`, `/api/inventory`) y filtran y ordenan en memoria. Esta receta se aplica cuando crezcan; entonces filtro y orden pasan al servidor.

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
