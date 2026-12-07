# Modelo de datos — Spec 081

Todo aditivo. F1 genera `0036_*.sql` y F3b (apariencia) `0037_*.sql` (`pnpm db:generate`), revisada a
mano, que viaja con el cambio y se aplica al arrancar el contenedor. Sin
backfill: las columnas nuevas son NULL y las instalaciones viejas actualizan
solas. «Reversible en la práctica»: nada la usa si `PEDIDOS` está apagado; quitar
las columnas/tabla no toca datos anteriores.

## Tabla nueva `inventory_category`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | text PK | prefijo nuevo en `src/lib/db/ids.ts`: `inventoryCategory: "icat"` |
| `organization_id` | text NOT NULL → `organization.id` `onDelete: cascade` | invariante del proyecto |
| `name` | text NOT NULL | como lo escribió la persona (1–60) |
| `name_key` | text NOT NULL | `name` normalizado: NFD sin marcas, minúsculas, espacios colapsados y recortados. Se calcula en una sola función pura (`src/lib/inventario-categorias.ts`, misma lógica que `normalizar` de `selector-articulo.tsx`) |
| `position` | integer NOT NULL default 0 | orden manual, 0..n-1 |
| `icon` | text NULLABLE | clave de la lista curada de íconos (ver abajo), p. ej. `"hammer"`, `"plane"`; NULL = sin ícono (los artículos sin foto muestran el monograma) |
| `active` | boolean NOT NULL default true | desactivar = `active=false` (no `archived_at`: el patrón de `inventory_item.active` ya existe) |
| `created_at`, `updated_at` | timestamp NOT NULL default now | |

Índices: `uniqueIndex("inventory_category_org_key_uq").on(organizationId, nameKey)`
(defensa final de la unicidad, como `inventory_item_org_sku_uq`);
`index("inventory_category_org_pos_idx").on(organizationId, position)`. Checks:
`char_length(name) BETWEEN 1 AND 60`. (Para `icon` no hay `CHECK`: ver abajo.)

### Ícono de categoría (decisión 6)

`icon` guarda una **clave propia estable** (minúsculas con guion), no el nombre
del export de `lucide-react`. Una tabla local en `src/lib/inventario-iconos.ts`
(módulo nuevo; cliente y servidor lo importan) traduce clave → componente, y
exporta `CLAVES_ICONO` (tupla `as const`) para `z.enum(CLAVES_ICONO)`. Solo se
empaquetan esos componentes (import nombrado por ícono, sin `import *`).

**Validación solo en servicio (Zod `z.enum`), sin `CHECK` en la base.** Razón:
la lista es de producto y va a crecer; un `CHECK (icon IN (...))` obligaría a una
migración por cada ícono nuevo (y a reescribir la restricción), mientras que
ampliar la tupla es un cambio de código sin migración. Costo asumido: la base
no impide un valor ajeno si alguien escribe SQL a mano; por eso el render trata
una clave desconocida como «sin ícono» (monograma) en lugar de lanzar, y la
única puerta de escritura de `icon` es `src/server/orders/categorias.ts`.
Sin migración adicional: la columna va en la misma `0036`, NULL, sin backfill.

Lista inicial (36; todos verificados como export existente en
`lucide-react@0.469.0`, leyendo `node_modules/lucide-react/dist/lucide-react.d.ts`):

| Rubro | Clave persistida → export de lucide |
|---|---|
| Ferretería y construcción (13) | `hammer` → `Hammer` · `wrench` → `Wrench` · `drill` → `Drill` · `plug-zap` → `PlugZap` (eléctrico) · `lightbulb` → `Lightbulb` · `paint-bucket` → `PaintBucket` · `paintbrush` → `Paintbrush` · `brick-wall` → `BrickWall` · `hard-hat` → `HardHat` · `cable` → `Cable` · `nut` → `Nut` (tornillería) · `ruler` → `Ruler` · `droplets` → `Droplets` (plomería) |
| Comercio y alimentos (7) | `shopping-bag` → `ShoppingBag` · `shopping-cart` → `ShoppingCart` · `tag` → `Tag` · `apple` → `Apple` · `wheat` → `Wheat` · `utensils` → `Utensils` · `coffee` → `Coffee` |
| Servicios y viajes (12) | `plane` → `Plane` · `map` → `Map` · `bed-double` → `BedDouble` (hotel) · `shield-check` → `ShieldCheck` (seguro/asistencia) · `car` → `Car` · `ticket` → `Ticket` (boleto) · `compass` → `Compass` · `sun` → `Sun` (playa) · `mountain` → `Mountain` · `luggage` → `Luggage` (paquetes) · `tree-palm` → `TreePalm` · `ship` → `Ship` |
| Neutros (4) | `package` → `Package` · `boxes` → `Boxes` · `star` → `Star` · `briefcase` → `Briefcase` |

Sustituciones al verificar: `Toolbox`/`ToolCase` (un «cofre de herramientas»)
**no existen** en 0.469 y tampoco `Screwdriver`; se cubren con `wrench`,
`hammer` y `drill`. «Sol/playa» usa `sun` y `tree-palm` (el nombre antiguo
`palmtree` ya no es el export).

Reglas de la tabla: una clave nunca se renombra ni se reutiliza para otro
dibujo (los datos guardados la referencian); se pueden añadir claves; quitar una
la vuelve «sin ícono» (monograma), no rompe. `iconoDeCategoria(clave)` devuelve
el componente o `null` si es NULL o desconocida.

Sin `unaccent` de Postgres: evita una extensión (constitución II) y mantiene la
regla de normalización en un solo lugar probado por unidad.

## Columnas nuevas en `inventory_item`

```ts
categoryId: text("category_id").references(() => inventoryCategory.id),          // NULLABLE, NO ACTION
imageAssetId: text("image_asset_id").references(() => mediaAsset.id, { onDelete: "set null" }), // NULLABLE
```
Índices: `inventory_item_org_category_idx (organization_id, category_id)` para
conteos y filtro.

### F3b — apariencia propia (migración `0037`)

```ts
icon: text("icon"),                                       // NULLABLE: clave de CLAVES_ICONO; NULL = el de la categoría
imageFit: text("image_fit").notNull().default("cover"),   // "cover" | "contain"
imageBg: text("image_bg").notNull().default("auto"),      // "auto" | "neutral" | "brand" | "info" | "success" | "warning" | "danger" | "#rrggbb" (F3c, sin migración)
```
`ALTER TABLE … ADD COLUMN` con default constante: aditiva, sin backfill ni reescritura
bloqueante; los artículos existentes quedan en `cover` + `auto` (no cambian de aspecto).
Sin `CHECK` y por la misma razón que `inventory_category.icon`: ampliar una lista de
producto no debe exigir migración. Única puerta de escritura: `updateInventoryItem` y
`createInventoryItem` (`src/server/orders/service.ts`), que rechazan lo que no esté en las
listas (`aparienciaInvalida`, `src/lib/inventario-apariencia.ts`). El render trata un valor
desconocido como el predeterminado (`ajusteSeguro`, `fondoSeguro`) y un ícono desconocido
como «sin ícono». El fondo es siempre una paleta de tokens, nunca un color libre.

### `category_id`: `NO ACTION`, no `set null`, no `restrict`

- Requisito: eliminar una categoría con artículos exige reasignar. `set null`
  desasignaría **en silencio** a quien asignó en carrera; la FK debe ser la
  defensa final, no el servicio.
- `RESTRICT` no es diferible y puede fallar el borrado en cascada de una
  organización (`organization` → items y categorías en la misma sentencia).
  `NO ACTION` (el default de Drizzle) se evalúa al final de la sentencia y la
  cascada pasa limpia. [Probar contra Postgres real: T1.4.]
- Borrado (servicio): una transacción que bloquea la categoría `FOR UPDATE`,
  hace `UPDATE inventory_item SET category_id = :moveTo WHERE organization_id AND
  category_id = :id` y luego `DELETE`. Si una asignación concurrente llega
  tarde, la FK la rechaza (23503) → 409 reintentable.
- FK simple y no compuesta (`organization_id, id`): el servicio valida que la
  categoría sea de la misma organización con `scoped()`, igual que el resto del
  dominio de 080.

### `image_asset_id`: reutilizar `media_asset`, `set null`

`media_asset` (`src/lib/db/schema.ts:519`) es una fila por archivo: `kind`,
`mime_type`, `file_name`, `file_size`, `storage_path`, `fetch_status`,
`organization_id` (cascade). No lleva conversación ni mensaje: **la propiedad la
expresa la tabla que la referencia** — `message.media_asset_id` (adjuntos,
línea 486) y `ad_attribution.image_asset_id` (018, línea 1110, mismo `set
null`), así que apuntar un artículo es el tercer uso de un patrón ya aceptado,
sin columna `purpose` ni cambio del enum `kind` (se usa `kind='image'`).

Qué aporta reutilizarla: el adaptador disco/bucket (`guardarMedia`,
`leerMedia`, `borrarMedia`), la ruta que sirve con sesión y cabeceras seguras
(`GET /api/media/[assetId]`), la validación `scoped()` y el borrado.
Una tabla propia duplicaría todo eso.

Cómo se llena la fila: `kind='image'`, `mime_type` del magic byte,
`file_size`, `storage_path = llaveDeMedia(org, assetId)`,
`fetch_status='available'` (el default es `pending`: si no se fija, la ruta
intentaría descargar de Meta), `wa_media_id` NULL, `file_name` NULL,
`caption` NULL.

Por qué `set null`: igual que el creativo del anuncio, borrar el asset deja el
artículo sin foto (vuelve al respaldo: ícono de su categoría o monograma) y no
con un enlace roto.

Reglas de ciclo de vida:
- **Un asset = un artículo.** No se comparten. Reemplazar crea un asset nuevo
  (id nuevo → URL nueva → caché del navegador correcta sin versionar), apunta el
  artículo y, **después del commit**, borra el asset viejo (fila + archivo).
- **Quitar la foto**: `image_asset_id = NULL` en transacción; después, borrar fila
  y archivo.
- **Desactivar artículo**: conserva la foto.
- **Eliminar artículo** (solo sin historial, `deleteInventoryItem`): tras el
  commit, borrar su asset. Con historial no se borra: se desactiva.
- **`eliminar.ts` (026)** barre assets candidatos tomados de mensajes y
  anuncios y solo borra los que ya nadie referencia
  (`src/server/inbox/eliminar.ts:216-235`); un asset de artículo nunca es
  candidato, pero **debe sumarse `inventory_item.image_asset_id` a su guarda
  «no referenciado»** como defensa (T3.6).
- **Eliminar la organización**: cascada borra filas; los archivos quedan
  huérfanos. No existe ese flujo en la app (una instancia = un negocio); queda
  documentado, sin barrido. Para `pnpm db:reset` y `resetDomain` (demo) sí se
  borran archivos de fotos de artículos (T4.3).
- **Huérfanos por fallo del borrado**: mejor esfuerzo con `warn` (mismo patrón
  que `borrarMedia`). Se acepta; un script de conciliación sería otra spec.
- `mediaAsset` NO se indexa por artículo; el listado hace `LEFT JOIN` solo si
  hace falta metadato; el DTO no lo necesita (ver contratos).

## Efecto en lo existente

- `customer_order_line` NO congela categoría, ícono ni foto: la línea guarda su
  snapshot de texto/precio (080). La foto (o el ícono de categoría) que se ve en
  un pedido es la actual del artículo.
- `inventory_import_backup.payload` (jsonb) añade `categoria` por artículo;
  sin cambio de esquema.
- `resetDomain` (`src/server/seed/demo.ts:~636`): borrar `inventory_item` y
  luego `inventory_category` (orden por la FK), y los archivos de imagen de los
  artículos.
