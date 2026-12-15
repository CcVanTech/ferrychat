# 0003 — Las fotos de artículo viven en `media_asset` y el almacén de medios

- **Fecha:** 2026-12-07
- **Estado:** Propuesto
- **Decisores:** dueño del proyecto (pendiente de aprobación)

## Contexto

La spec 081 añade una foto principal opcional por artículo de inventario.
Hay que decidir dónde se guarda el archivo, qué fila lo representa y cómo se
sirve. Restricciones: soberanía (constitución II: sin servicios de terceros por
defecto), una instancia = un negocio, aislamiento por `organization_id`, y el
proyecto no tiene librería de imágenes en el servidor. Ya existe el almacén de
medios `src/lib/storage/medios.ts` (disco `MEDIA_DIR` o bucket S3-compatible
opcional, 037) y la tabla `media_asset`, que ya referencian `message` y
`ad_attribution.image_asset_id` (spec 018).

## Decisión

- El archivo se guarda con `saveMediaFile` (adaptador disco/bucket) con llave
  `{organización}/{assetId}`; nunca se escribe directo en `MEDIA_DIR`.
- Su fila es un `media_asset` con `kind='image'` y `fetch_status='available'`;
  la propiedad la expresa `inventory_item.image_asset_id` (NULLABLE, `onDelete:
  set null`), no una columna `purpose` ni una tabla propia.
- Un asset pertenece a un solo artículo y es inmutable: reemplazar crea un
  asset nuevo y borra el anterior tras el commit.
- Se sirve con `GET /api/media/[assetId]` (sesión, `nosniff`, CSP `sandbox`);
  sin URLs públicas ni redirección al bucket.
- La imagen se reduce en el navegador (≤ 640 px, WebP/JPEG) y el servidor valida
  por magic bytes, topes (1 MB, 2 048 px) y limpia metadatos sin recodificar.

## Alternativas consideradas

- **Tabla `inventory_image` propia** — duplicaría guardado, lectura, borrado y
  cabeceras seguras que `media_asset` y `/api/media` ya resuelven.
- **URL externa** — caduca, filtra la IP del operador a terceros y rompe la
  soberanía y el acceso solo con sesión.
- **`bytea` en Postgres** — infla respaldos y ignora el adaptador de bucket.
- **`sharp` en el servidor** — dependencia nativa pesada para una imagen por
  artículo; se reabre solo si hace falta generar miniaturas del lado servidor.

## Consecuencias

- Se reutiliza código probado y el bucket opcional funciona sin trabajo extra.
- El servidor no redimensiona: un cliente de API puede subir hasta el tope
  (1 MB / 2 048 px). Aceptado y acotado.
- Borrados fuera del commit pueden dejar archivos huérfanos (inofensivos); no
  hay barrido de conciliación. Eliminar una organización tampoco borra archivos
  (no existe ese flujo hoy).
- Quien limpie `media_asset` (p. ej. `src/server/inbox/eliminar.ts`) debe contar
  `inventory_item.image_asset_id` como referencia.
- Si más adelante se necesitan miniaturas, se añade `thumb_asset_id` (aditivo).
