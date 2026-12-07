import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  MAX_BYTES_IMAGEN,
  MAX_LADO_IMAGEN,
  MIME_DE_IMAGEN,
  dimensionesDeImagen,
  limpiarMetadatos,
  sniffImagen,
  urlDeImagenDeArticulo,
} from "@/lib/inventario-imagen";
import { deleteMediaFile, saveMediaFile } from "@/server/whatsapp/media";

/**
 * 081 — Foto de un artículo. Vive en `media_asset` (kind `image`) y el artículo
 * la referencia con `inventory_item.image_asset_id` (ADR 0003). Un asset es de
 * UN solo artículo y no se modifica: reemplazar crea uno nuevo y, ya hecho el
 * commit, borra el anterior (fila y archivo). El archivo se escribe con la
 * puerta de medios (`saveMediaFile`: disco o bucket, con caída a disco).
 */

export type ErrorDeImagen =
  | "imagen_no_soportada"
  | "imagen_demasiado_grande"
  | "imagen_dimensiones"
  | "imagen_vacia"
  | "imagen_corrupta";

export type ResultadoImagen =
  | { status: "ok"; imageAssetId: string | null; imageUrl: string | null }
  | { status: "not_found" }
  | { status: "error"; codigo: ErrorDeImagen };

const FOTO_VACIA = { status: "ok", imageAssetId: null, imageUrl: null } as const;

/** Borra fila y archivo de un asset que ya nadie referencia; mejor esfuerzo, nunca lanza. */
async function descartarAsset(organizationId: string, assetId: string): Promise<void> {
  try {
    await getDb()
      .delete(schema.mediaAsset)
      .where(scoped(schema.mediaAsset.organizationId, organizationId, eq(schema.mediaAsset.id, assetId)));
  } catch (error) {
    console.warn(`[inventario] no se pudo borrar el asset ${assetId}: ${error instanceof Error ? error.message : "error"}`);
  }
  await deleteMediaFile(organizationId, assetId).catch((error) => {
    console.warn(`[inventario] no se pudo borrar el archivo de ${assetId}: ${error instanceof Error ? error.message : "error"}`);
  });
}

/** Misma limpieza para quien borra el artículo entero (`deleteInventoryItem`). */
export const descartarFotoDeArticulo = descartarAsset;

async function existeArticulo(organizationId: string, itemId: string): Promise<boolean> {
  const [fila] = await getDb()
    .select({ id: schema.inventoryItem.id })
    .from(schema.inventoryItem)
    .where(scoped(schema.inventoryItem.organizationId, organizationId, eq(schema.inventoryItem.id, itemId)))
    .limit(1);
  return Boolean(fila);
}

export async function guardarImagen(input: {
  organizationId: string;
  itemId: string;
  bytes: Uint8Array;
}): Promise<ResultadoImagen> {
  const { organizationId, itemId, bytes } = input;
  // Un artículo ajeno es 404 sea cual sea el archivo: no se filtra existencia.
  if (!(await existeArticulo(organizationId, itemId))) return { status: "not_found" };

  if (bytes.byteLength === 0) return { status: "error", codigo: "imagen_vacia" };
  if (bytes.byteLength > MAX_BYTES_IMAGEN) return { status: "error", codigo: "imagen_demasiado_grande" };
  const tipo = sniffImagen(bytes);
  if (tipo === "unsupported") return { status: "error", codigo: "imagen_no_soportada" };
  const dim = dimensionesDeImagen(bytes, tipo);
  if (!dim || dim.ancho > MAX_LADO_IMAGEN || dim.alto > MAX_LADO_IMAGEN) {
    return { status: "error", codigo: "imagen_dimensiones" };
  }
  const limpia = limpiarMetadatos(bytes, tipo);
  if (!limpia) return { status: "error", codigo: "imagen_corrupta" };

  const assetId = newId("mediaAsset");
  const mime = MIME_DE_IMAGEN[tipo];
  const storagePath = await saveMediaFile(organizationId, assetId, limpia, mime);

  let anterior = null as string | null;
  try {
    const encontrado = await getDb().transaction(async (tx) => {
      const [item] = await tx
        .select({ imageAssetId: schema.inventoryItem.imageAssetId })
        .from(schema.inventoryItem)
        .where(scoped(schema.inventoryItem.organizationId, organizationId, eq(schema.inventoryItem.id, itemId)))
        .limit(1)
        .for("update");
      if (!item) return false;
      await tx.insert(schema.mediaAsset).values({
        id: assetId,
        organizationId,
        kind: "image",
        mimeType: mime,
        fileSize: limpia.byteLength,
        storagePath,
        // Por defecto sería `pending` y la ruta de medios intentaría bajarlo de Meta.
        fetchStatus: "available",
      });
      await tx
        .update(schema.inventoryItem)
        .set({ imageAssetId: assetId, updatedAt: new Date() })
        .where(scoped(schema.inventoryItem.organizationId, organizationId, eq(schema.inventoryItem.id, itemId)));
      anterior = item.imageAssetId;
      return true;
    });
    if (!encontrado) {
      // El artículo se borró mientras tanto: el archivo ya escrito no queda huérfano.
      await deleteMediaFile(organizationId, assetId).catch(() => {});
      return { status: "not_found" };
    }
  } catch (error) {
    await deleteMediaFile(organizationId, assetId).catch(() => {});
    throw error;
  }

  // Ya con el commit hecho: el asset viejo ya no lo referencia nadie.
  if (anterior && anterior !== assetId) await descartarAsset(organizationId, anterior);
  return { status: "ok", imageAssetId: assetId, imageUrl: urlDeImagenDeArticulo(assetId) };
}

/** Quita la foto: idempotente (sin foto → ok). */
export async function quitarImagen(input: { organizationId: string; itemId: string }): Promise<ResultadoImagen> {
  const { organizationId, itemId } = input;
  const anterior = await getDb().transaction(async (tx) => {
    const [item] = await tx
      .select({ imageAssetId: schema.inventoryItem.imageAssetId })
      .from(schema.inventoryItem)
      .where(scoped(schema.inventoryItem.organizationId, organizationId, eq(schema.inventoryItem.id, itemId)))
      .limit(1)
      .for("update");
    if (!item) return undefined;
    if (item.imageAssetId) {
      await tx
        .update(schema.inventoryItem)
        .set({ imageAssetId: null, updatedAt: new Date() })
        .where(scoped(schema.inventoryItem.organizationId, organizationId, eq(schema.inventoryItem.id, itemId)));
    }
    return item.imageAssetId;
  });
  if (anterior === undefined) return { status: "not_found" };
  if (anterior) await descartarAsset(organizationId, anterior);
  return FOTO_VACIA;
}
