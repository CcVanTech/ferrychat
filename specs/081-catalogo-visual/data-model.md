# Modelo de datos — Spec 081

Todo aditivo. Una migración (`pnpm db:generate` → `0036_*.sql`), revisada a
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
| `active` | boolean NOT NULL default true | desactivar = `active=false` (no `archived_at`: el patrón de `inventory_item.active` ya existe) |
| `created_at`, `updated_at` | timestamp NOT NULL default now | |

Índices: `uniqueIndex("inventory_category_org_key_uq").on(organizationId, nameKey)`
(defensa final de la unicidad, como `inventory_item_org_sku_uq`);
`index("inventory_category_org_pos_idx").on(organizationId, position)`. Checks:
`char_length(name) BETWEEN 1 AND 60`.

Sin `unaccent` de Postgres: evita una extensión (constitución II) y mantiene la
regla de normalización en un solo lugar probado por unidad.

## Columnas nuevas en `inventory_item`

```ts
categoryId: text("category_id").references(() => inventoryCategory.id),          // NULLABLE, NO ACTION
imageAssetId: text("image_asset_id").references(() => mediaAsset.id, { onDelete: "set null" }), // NULLABLE
```
Índices: `inventory_item_org_category_idx (organization_id, category_id)` para
conteos y filtro.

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
artículo sin foto (vuelve al monograma) y no con un enlace roto.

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

- `customer_order_line` NO congela categoría ni foto: la línea guarda su
  snapshot de texto/precio (080). La foto que se ve en un pedido es la
  actual del artículo.
- `inventory_import_backup.payload` (jsonb) añade `categoria` por artículo;
  sin cambio de esquema.
- `resetDomain` (`src/server/seed/demo.ts:~636`): borrar `inventory_item` y
  luego `inventory_category` (orden por la FK), y los archivos de imagen de los
  artículos.
