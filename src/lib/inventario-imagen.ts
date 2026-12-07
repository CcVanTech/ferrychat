/** 081 — URL de la foto de un artículo (se sirve con `GET /api/media/[assetId]`), o null sin foto. */
export function urlDeImagenDeArticulo(imageAssetId: string | null | undefined): string | null {
  return imageAssetId ? `/api/media/${encodeURIComponent(imageAssetId)}` : null;
}
