import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { folioPedido } from "@/lib/eventos-hilo";
import {
  datosDeEtiqueta, instruccionDeCobro, problemasDeEtiqueta, remitenteDeEtiqueta,
  type DatosDeEtiqueta, type ProblemaDeEtiqueta, type RemitenteDeEtiqueta,
} from "@/lib/etiquetas";
import type { AjustesDeImpresion } from "@/lib/negocio-ajustes";
import { getBranding } from "@/server/branding";
import { businessTimezone } from "@/server/analytics/period";
import { leerAjustesDeEmpresa, leerAjustesDeImpresion } from "@/server/orders/negocio";
import { sumaDeAbonos } from "@/server/orders/pagos";

/**
 * 092 — Datos de las etiquetas de envío. La dirección sale de la COPIA del
 * pedido (`delivery_address`), nunca de la dirección viva del cliente, y no hay
 * notas ni totales. 128 — La instrucción de cobro va solo si se pide, y el
 * saldo solo con `verSaldo` (permiso efectivo que decide la ruta).
 */

const { customerOrder: pedido, contact } = schema;

export type EtiquetaDePedido =
  | { orderId: string; folio: string; ok: true; etiqueta: DatosDeEtiqueta }
  | { orderId: string; folio: string; ok: false; problemas: ProblemaDeEtiqueta[] };

export type DatosParaEtiquetas = {
  etiquetas: EtiquetaDePedido[];
  /** Ids pedidos que no existen en la organización (o no se pueden ver). */
  noEncontrados: string[];
  remitente: RemitenteDeEtiqueta;
  impresion: AjustesDeImpresion;
};

export async function datosParaEtiquetas(
  organizationId: string,
  orderIds: readonly string[],
  cobro?: { verSaldo: boolean },
): Promise<DatosParaEtiquetas> {
  const ids = [...new Set(orderIds)];
  const [filas, empresa, impresion, marca, zona] = await Promise.all([
    ids.length === 0 ? [] : getDb().select({
      id: pedido.id, status: pedido.status, deliveryType: pedido.deliveryType, deliveryAddress: pedido.deliveryAddress,
      deliveryDate: pedido.deliveryDate, contactName: contact.name, contactPhone: contact.phone,
      collectionMode: pedido.collectionMode, totalMinor: pedido.totalMinor, currency: pedido.currency,
      pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
    }).from(pedido)
      .innerJoin(contact, scoped(contact.organizationId, organizationId, eq(contact.id, pedido.contactId)))
      .where(scoped(pedido.organizationId, organizationId, inArray(pedido.id, ids))),
    leerAjustesDeEmpresa(organizationId),
    leerAjustesDeImpresion(organizationId),
    getBranding(organizationId),
    businessTimezone(organizationId),
  ]);
  const ahora = new Date();
  const remitente = remitenteDeEtiqueta(empresa, marca.name);
  const porId = new Map(filas.map((f) => [f.id, f]));
  const etiquetas: EtiquetaDePedido[] = [];
  const noEncontrados: string[] = [];
  // En el orden en que se pidieron: la hoja sale como la persona seleccionó.
  for (const id of ids) {
    const f = porId.get(id);
    if (!f) { noEncontrados.push(id); continue; }
    const folio = folioPedido(f.id);
    const problemas = problemasDeEtiqueta(f);
    etiquetas.push(problemas.length > 0
      ? { orderId: f.id, folio, ok: false, problemas }
      : {
        orderId: f.id, folio, ok: true,
        etiqueta: datosDeEtiqueta({
          orderId: f.id, folio, contactName: f.contactName, contactPhone: f.contactPhone,
          deliveryAddress: f.deliveryAddress ?? "", deliveryDate: f.deliveryDate, remitente,
          zona, ahora, cobro: cobro && instruccionDeCobro(f, cobro.verSaldo),
        }),
      });
  }
  return { etiquetas, noEncontrados, remitente, impresion };
}
