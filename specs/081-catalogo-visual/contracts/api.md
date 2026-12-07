# Contratos — Spec 081

API **interna** de la UI (como `/api/inventory/*` de 080: no es contrato
público). Todas: `withAuth`, `pedidosEnabled()` (si no → 404 sin cuerpo),
`scoped()`, `route.ts` solo exporta handlers (la lógica vive en
`src/server/orders/categorias.ts` y `src/server/orders/imagen.ts`). Errores con
`apiError(status, code, message)` → `{ error: { code, message } }`.

## Ruteo (Next App Router)

Los segmentos estáticos ganan a los dinámicos, igual que hoy `movements`,
`import` y `export.csv` conviven con `[id]`. Nuevos:

```
src/app/api/inventory/categories/route.ts                  GET, POST
src/app/api/inventory/categories/[categoryId]/route.ts     PATCH, DELETE
src/app/api/inventory/categories/order/route.ts            PUT
src/app/api/inventory/[id]/image/route.ts                  PUT, DELETE
```
Los ids de artículo son `sku_…` y los de categoría `icat_…`: no hay colisión
con el segmento estático `categories`.

## Categorías

### `GET /api/inventory/categories`
200 `{ categories: CategoriaDto[], uncategorized: number }`, orden por
`position`. Cualquier miembro. Una sola consulta con `LEFT JOIN … GROUP BY`
(sin N+1); incluye inactivas.

```ts
type CategoriaDto = {
  id: string; name: string; position: number; active: boolean;
  icon: string | null; // clave de CLAVES_ICONO (`src/lib/inventario-iconos.ts`) o null
  itemCount: number;   // artículos asignados (activos e inactivos)
};
```

### `POST /api/inventory/categories` — `canConfigure`
Body Zod `.strict()`: `{ name: string(trim, 1..60), icon?: ClaveIcono | null }`
con `ClaveIcono = z.enum(CLAVES_ICONO)` (lista cerrada, ver `data-model.md`).
201 `{ category }`. Inserta con `position = max+1` y `onConflictDoNothing` sobre
`(organization_id, name_key)`.
Errores: 403 `forbidden`, 409 `categoria_existe`, 422 `invalid_body`,
422 `icono_invalido` (clave fuera de la lista; es el código tipado, el 422
genérico `invalid_body` queda para el resto del cuerpo).

### `PATCH /api/inventory/categories/[categoryId]` — `canConfigure`
Body `.strict()` con al menos un campo:
`{ name?: string, active?: boolean, icon?: ClaveIcono | null }` (`null` quita el
ícono; omitirlo lo conserva). 200 `{ category }`. Errores: 403, 404 `not_found`,
409 `categoria_existe`, 422 (`invalid_body`, `icono_invalido`).

### `PUT /api/inventory/categories/order` — `canConfigure`
Body: `{ ids: string[] }` con **todas** las categorías de la organización, sin
repetidos. Reescribe `position` 0..n-1 en una transacción. 200 `{ categories }`.
Errores: 403, 422 `orden_incompleto` (faltan, sobran o repiten ids),
404 `not_found` si un id es ajeno.

### `DELETE /api/inventory/categories/[categoryId]?moveTo=<id|none>` — `canConfigure`
- 0 artículos: borra; `moveTo` se ignora. 200 `{ deleted: true, moved: 0 }`.
- N > 0: `moveTo` obligatorio: `none` (queda sin categoría) o el id de OTRA
  categoría **activa** de la organización. Reasigna y borra en una transacción.
  200 `{ deleted: true, moved: N }`.
Errores: 403, 404, 409 `categoria_con_articulos` (`message` incluye N),
422 `moveTo_invalido` (es la misma, ajena o inactiva), 409 `conflicto` si la FK
rechaza una asignación concurrente (reintentar).

## Artículos (cambios aditivos a 080)

- `POST /api/inventory` y `PATCH /api/inventory/[id]` aceptan
  `categoryId: string | null` (opcional; en PATCH `null` quita la categoría). Se
  valida con `scoped()`: ajena/inexistente → 422 `categoria_invalida`; inactiva
  (y distinta de la ya asignada) → 422 `categoria_inactiva`. `articuloPatchSchema`
  (`src/server/orders/articulo-patch.ts`) gana el campo; sigue `.strict()`.
- **F3b — apariencia propia del artículo** (`POST /api/inventory` y `PATCH
  /api/inventory/[id]`, cualquier miembro; no exige `canConfigure`):
  `{ icon?: ClaveIcono | null, imageFit?: "cover" | "contain", imageBg?: FondoArticulo }`
  con `FondoArticulo = "auto" | "neutral" | "brand" | "info" | "success" | "warning" | "danger" | "#rrggbb"`
  (listas en `src/lib/inventario-apariencia.ts`; los atajos son tokens del tema y, desde F3c,
  también se admite un color libre elegido por la persona). Los campos llegan como texto y el servicio los valida contra las listas
  cerradas con zod (`aparienciaInvalida`): 422 `icono_invalido`, `ajuste_invalido` o
  `fondo_invalido` (el código del primer campo inválido). F3c: `imageBg` también acepta un
  color libre `^#[0-9a-f]{6}$` (minúsculas; `#ABC`, `#ffffff00` y similares → `fondo_invalido`). `icon: null` quita el ícono propio
  (vuelve al de la categoría); omitir un campo lo conserva. Sin ellos en el alta valen los
  predeterminados de la base: `icon` NULL, `imageFit` `cover`, `imageBg` `auto`.
- **F3c — nombre y SKU**: `PATCH /api/inventory/[id]` acepta `name` (1–160) y `sku` (1–80),
  ambos recortados como en el alta; cualquier miembro. El SKU es único por organización
  comparando con `claveSku` (sin mayúsculas ni espacios repetidos, igual que el CSV): choque →
  **409 `sku_duplicado`** y no se guarda ningún campo del PATCH. Artículo ajeno → 404. El
  cambio no toca las líneas de pedidos confirmados (guardan su copia).
- **La foto NO entra por PATCH**: la foto va por su ruta.
- `GET /api/inventory` hoy devuelve `select()` crudo (`{ items }`); sigue igual
  y **se añade, sin quitar nada**:

```ts
type ArticuloDto = /* campos actuales de la fila + */ {
  categoryId: string | null;
  category: { id: string; name: string; icon: string | null; active: boolean } | null;
  imageAssetId: string | null;
  imageUrl: string | null;   // `/api/media/${imageAssetId}` o null
  // F3b — vienen en la fila del artículo (no son de la categoría):
  icon: string | null;       // ícono propio; NULL = usa `category.icon`
  imageFit: string;          // "cover" | "contain" (default "cover")
  imageBg: string;           // "auto" | paleta de tokens | "#rrggbb" (default "auto")
};
```
`category.icon` permite pintar la cadena foto → ícono del artículo → ícono de la categoría
→ monograma sin otra consulta. Una consulta con `LEFT JOIN inventory_category`; `imageUrl` se arma en una
función pura (`src/lib/inventario-imagen.ts`), no por artículo → sin N+1 y sin
consultar `media_asset`. Quitar columnas o renombrar `items` rompería a
`contact-panel.tsx` y al inventario: prohibido.
- `GET /api/inventory/export.csv` añade la columna `categoria` al final (ver
  plan, CSV).

## Foto

### `PUT /api/inventory/[id]/image`
Cuerpo **crudo** (no multipart) con `content-type` image/*, igual que el icono
de marca (`src/app/api/settings/branding/favicon/route.ts`): un parser de
formularios no compra nada para un archivo suelto. Quien puede: cualquier miembro
(P2). Pasos del servicio:

1. `scoped()` busca el artículo (404 `not_found` si no es de la organización).
2. Límite de tasa por organización: `checkRateLimit("inv-img:<org>", { windowMs: 60_000, max: 30 })` → 429 `rate_limited`.
3. `content-length` y bytes leídos (`leerCuerpoAcotado`, sin bufferizar de más): 0 bytes →
   422 `imagen_vacia`; > 1 048 576 → 413 `imagen_demasiado_grande`.
4. Tipo por **magic bytes** (JPEG `FFD8FF`, PNG `89504E47…`, WebP `RIFF….WEBP`);
   cualquier otro (SVG, GIF, HTML, aunque diga `image/png`) → 422 `imagen_no_soportada`.
5. Dimensiones leídas de la cabecera (PNG IHDR, JPEG SOFn, WebP VP8/VP8L/VP8X):
   ancho o alto > 2 048 o ilegible → 422 `imagen_dimensiones`.
6. Limpieza de metadatos sin recodificar (JPEG: APP1/APP13; PNG: `eXIf`, `tEXt`,
   `zTXt`, `iTXt`; WebP: chunks `EXIF`/`XMP ` + bits de `VP8X` + tamaño RIFF).
   Si el archivo está corrupto → 422 `imagen_corrupta`.
7. `guardarMedia(org, assetId, buf, mime)`; insertar `media_asset` y actualizar
   `inventory_item.image_asset_id` en una transacción; tras el commit, borrar el
   asset anterior (mejor esfuerzo).

200 `{ item: { id, imageAssetId, imageUrl } }`. Errores: 403 no aplica (miembros), 404
`not_found`, 413 `imagen_demasiado_grande`, 422 (`imagen_vacia`, `imagen_no_soportada`,
`imagen_dimensiones`, `imagen_corrupta`), 429 `rate_limited`. La apariencia (`icon`,
`imageFit`, `imageBg`) no se toca al subir, reemplazar o quitar la foto.

### `DELETE /api/inventory/[id]/image`
Pone `image_asset_id = NULL` y borra asset y archivo después del commit.
200 `{ item: { id, imageAssetId: null, imageUrl: null } }`; sin foto → 200 idempotente;
artículo ajeno → 404.

## Servir la imagen

Se reutiliza `GET /api/media/[assetId]` (`src/app/api/media/[assetId]/route.ts`),
sin cambios:
- Exige sesión y filtra por organización (asset ajeno → 404). Un `<img src>`
  del mismo origen manda la cookie de sesión: funciona.
- Cabeceras (`mediaResponseHeaders`): `content-type` image/webp|jpeg|png,
  `content-disposition: inline`, `x-content-type-options: nosniff`, CSP
  `default-src 'none'; sandbox`, `cache-control: private, max-age=86400`.
  Como el id cambia al reemplazar, la caché de un día nunca enseña una foto
  vieja; es opcional subirla a `immutable` solo para estos assets.
- Modo bucket: `leerAdjunto` → `readMediaFile` → `leerMedia` lee en bucket y en
  disco; el cliente no ve diferencia ni se redirige al bucket (nunca URL
  pública).
- Archivo perdido: 410 `gone`; la UI cae un paso en la cadena (ícono del artículo, ícono de la
  categoría o, si no hay, monograma).

## Reducción en el navegador (contrato del cliente)

F3c: el canvas ya NO se rellena de blanco; una transparencia se conserva en WebP para que el
fondo del artículo se vea a través de ella. Solo al caer a JPEG se pinta blanco detrás.

`src/lib/inventario-imagen.ts` (puro + `canvas`): `createImageBitmap(file,
{ imageOrientation: "from-image" })`, escala para que el lado largo sea ≤ 640 px
(sin ampliar), dibuja en canvas (fondo blanco si había transparencia al pasar a
JPEG), `toBlob("image/webp", 0.82)` con respaldo `image/jpeg` 0.85 si el
navegador devuelve PNG (señal de que no codifica WebP). Objetivo ≤ 150 KB; si
aún supera 1 MB, error local «La imagen es demasiado grande». Origen aceptado:
JPEG/PNG/WebP hasta 15 MB; HEIC solo si el navegador lo decodifica, si no, mensaje
claro.

## Versionado

Agregar llaves a `ArticuloDto` (incluidas `icon`, `imageFit` e `imageBg` de F3b), a
`CategoriaDto` (`icon`) y a `POST/PATCH` cabe; nada se quita ni se
renombra. No hay cambios en `/api/bot/*`, `/api/v1/*`, MCP ni `docs/openapi.json`.
