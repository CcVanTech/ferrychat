import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { esFechaValida, textoDeDireccion } from "@/lib/pedidos-entrega";
import type { getDb } from "@/lib/db";

/** 087 — Piezas de la entrega de un pedido que comparten crear y editar. */

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** `YYYY-MM-DD` real del calendario (una fecha sin hora ni zona). */
export const fechaEntregaSchema = z.string().refine(esFechaValida, "Fecha inválida (usa AAAA-MM-DD)");

/**
 * Dirección guardada de ESTE contacto en ESTA organización, ya convertida al
 * texto que se copia al pedido. `null` si no existe o es de otro contacto.
 * El pedido no guarda una referencia viva: el id es solo dato de origen.
 */
export async function direccionParaCopiar(
  tx: Tx, organizationId: string, contactId: string, addressId: string
): Promise<{ id: string; texto: string } | null> {
  const [fila] = await tx.select().from(schema.contactAddress).where(scoped(
    schema.contactAddress.organizationId, organizationId,
    and(eq(schema.contactAddress.id, addressId), eq(schema.contactAddress.contactId, contactId))
  )).limit(1).for("key share"); // un borrado simultáneo espera a este pedido (o este no la encuentra)
  return fila ? { id: fila.id, texto: textoDeDireccion(fila) } : null;
}

/** 23503 sobre `delivery_address_id`: la dirección se borró entre la lectura y la escritura. */
export function esDireccionBorrada(error: unknown): boolean {
  const causa = (error as { cause?: { code?: string; constraint_name?: string } })?.cause ?? (error as { code?: string; constraint_name?: string });
  return causa?.code === "23503" && /delivery_address/.test(causa.constraint_name ?? "");
}
