# 096 — Plan

## Puerta constitucional previa

Dato org-first (`organization_id` ya presente), consultas con `scoped()`, sin
integraciones ni secretos nuevos. Migración aditiva propia de la función,
independiente de la bandera `PEDIDOS` (se aplica igual; la UI y la API
responden 404 con la bandera apagada como las familias actuales). No cambia
contratos públicos: `/api/inventory/families` es API interna y solo suma el
campo `icon` en sus DTO.

## Diseño

- Añadir `icon text` nullable a `inventory_family` en `src/lib/db/schema.ts`.
  Una sola columna guarda la clave de `CLAVES_ICONO` o un emoji completo;
  `NULL` significa sin ícono. Se valida en Zod/servicio y no lleva CHECK para
  poder ampliar las listas sin migración, igual que `inventory_category.icon`
  e `inventory_item.icon`.
- Generar la migración aditiva con Drizzle desde `4b8a452`: resultado
  `drizzle/0042_steep_aqueduct.sql` (`ALTER TABLE "inventory_family" ADD COLUMN
  "icon" text`) y `drizzle/meta/0042_snapshot.json`. **Nota de integración:** el
  número y el `_journal.json` deben reconciliarse con la rama de recordatorio
  antes de integrar; no editar el journal a mano.
- Módulo puro `src/lib/familias-icono.ts`: predicados de clave existente y
  emoji aceptable. Emoji = exactamente un grapheme con
  `Intl.Segmenter` (con respaldo para entornos sin él), que contenga pictográfico
  extendido, bandera de dos indicadores regionales o keycap válido; se rechazan
  texto, espacios, controles, HTML y URLs. Exporta también el tipo de ícono para
  renderizar y normalizar valores desconocidos a `null`.
- Validación Zod en `src/server/orders/familias-http.ts` para `POST` y `PATCH`
  (`icon` opcional nullable; `PATCH {}` inválido). `guardarFamilia` recibe
  `icon?: string | null`: `undefined` conserva el actual, `null` lo quita; el
  alta sin `icon` guarda `null`. `listarFamilias` y el `returning` incluyen
  `icon`. No cambian bloqueos, jerarquía ni permisos.
- UI:
  - `IconoFamilia` (cliente, decorativo): clave → icono lucide; emoji → texto
    con `aria-hidden`; ausente/desconocido → carpeta neutra de fallback.
  - Selector de familia del diálogo: `GrupoOpciones` para «Lista | Emoji | Sin
    ícono». Reutiliza `SelectorIcono` de Categorías con una prop opcional
    retrocompatible para no duplicar «Sin ícono» en modo lista (su API y su
    comportamiento por defecto no cambian). El modo emoji usa el catálogo local
    `src/lib/emojis.ts`, búsqueda con `filterEmojis`, categorías y `GrupoOpciones`
    para seleccionar un emoji con teclado; no hay subida ni texto libre.
  - `DialogoFamilia` inicializa el estado con el `icon` actual, envía `icon`
    en `POST`/`PATCH` y muestra el error del servidor si la validación falla.
  - Árbol de `Organizacion`: muestra `IconoFamilia` junto al nombre con
    `break-words` y sin reemplazar la etiqueta accesible del botón.
  - `SelectorFamilia`: adjunta `icon` desde el índice, prefija el emoji en la
    etiqueta de la opción nativa y muestra un `IconoFamilia` decorativo junto
    al control para el valor elegido (los iconos de lista no caben dentro de
    `<option>`, así que se superponen al control sin cambiar su API nativa,
    teclado ni `selectOption`).
- Pruebas: unitarias del módulo puro (graphemes, rechazos), render de UI
  (árbol/selector/selector de íconos, accesibilidad y fallback), integración
  Postgres de la API (persistencia, omitido vs null, validación, aislamiento,
  permisos, bandera), y un guion/E2E de demostración separado con datos
  sintéticos y Playwright sobre una instancia local descartable.
- Verificación: lint, typecheck, unitarias, suite Postgres aislada y build en
  copia/worktree aislado sin servidor de desarrollo ajeno; sin credenciales
  reales. Reportar la nota de reconciliación de migración antes de integrar.
