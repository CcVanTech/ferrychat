import type { ActorAuditoria } from "@/server/permisos/auditoria";
import { dejar } from "@/server/actividad/constancia";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { evaluarFiscalPedido, ordenarVigencias, type ConfiguracionFiscalArticulo, type FiscalPedidoDto } from "@/lib/fiscal-pedido";
import { huellaMaterial, type FotografiaFiscal } from "@/lib/impuestos";
import type { PromoPreviewDto } from "@/lib/promos";
import { getBranding } from "@/server/branding";
import { lineasDePedidoParaPromo, tokenDeHuella } from "./promo";

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
const { inventoryItem, businessSetting } = schema;

/** El escritor cambia artículo y zona juntos; la venta toma el compartido antes de tocar inventario. */
export async function bloquearConfiguracionFiscal(tx: Transaccion, organizationId: string, escritura = false) {
  const clave = sql`hashtextextended(${`inventario:fiscal:${organizationId}`}, 0)`;
  await tx.execute(escritura
    ? sql`select pg_advisory_xact_lock(${clave})`
    : sql`select pg_advisory_xact_lock_shared(${clave})`);
}

async function zonaFiscalDeOrganizacion(db: Transaccion, organizationId: string) {
  const [fila] = await db.select({ zona: businessSetting.zonaFiscal }).from(businessSetting)
    .where(scoped(businessSetting.organizationId, organizationId)).limit(1);
  return fila?.zona ?? null;
}

export async function contextoFiscalDelNegocio(tx: Transaccion, organizationId: string) {
  const [zona, { currency: monedaNegocio }] = await Promise.all([
    zonaFiscalDeOrganizacion(tx, organizationId), getBranding(organizationId, tx),
  ]);
  return { zona, monedaNegocio };
}

async function leerArticulo(tx: Transaccion, organizationId: string, id: string): Promise<ConfiguracionFiscalArticulo | null> {
  const [articulo] = await tx.select({ periodos: inventoryItem.periodosFiscales }).from(inventoryItem)
    .where(scoped(inventoryItem.organizationId, organizationId, eq(inventoryItem.id, id))).limit(1);
  if (!articulo) return null;
  const zona = await zonaFiscalDeOrganizacion(tx, organizationId);
  const periodos = articulo.periodos ?? [];
  return { zona, periodos, revision: tokenDeHuella(JSON.stringify([organizationId, id, zona, periodos])) };
}

export function leerConfiguracionFiscal(organizationId: string, id: string) {
  return getDb().transaction((tx) => leerArticulo(tx, organizationId, id), {
    isolationLevel: "repeatable read", accessMode: "read only",
  });
}

export async function guardarConfiguracionFiscal(organizationId: string, id: string, datos: ConfiguracionFiscalArticulo, actor?: ActorAuditoria) {
  return getDb().transaction(async (tx) => {
    await bloquearConfiguracionFiscal(tx, organizationId, true);
    const actual = await leerArticulo(tx, organizationId, id);
    if (!actual) return { estado: "no_encontrado" } as const;
    if (actual.revision !== datos.revision) return { estado: "requiere_revision" } as const;
    // Una zona en uso no se puede borrar desde el editor de un artículo.
    if (datos.zona === null && (actual.zona !== null || datos.periodos.length > 0)) {
      return { estado: "zona_requerida" } as const;
    }
    const periodos = ordenarVigencias(id, datos.periodos);
    const [guardado] = await tx.update(inventoryItem)
      .set({ periodosFiscales: periodos.length ? periodos : null, updatedAt: new Date() })
      .where(scoped(inventoryItem.organizationId, organizationId, eq(inventoryItem.id, id)))
      .returning({ id: inventoryItem.id });
    if (!guardado) return { estado: "no_encontrado" } as const;
    if (datos.zona !== actual.zona) {
      await tx.insert(businessSetting).values({ organizationId, zonaFiscal: datos.zona })
        .onConflictDoUpdate({
          target: businessSetting.organizationId,
          set: { zonaFiscal: datos.zona, updatedAt: new Date() },
          setWhere: scoped(businessSetting.organizationId, organizationId),
        });
    }
    await dejar(tx, actor, organizationId, "articulo.impuestos_programados", "articulo", id);
    const config = await leerArticulo(tx, organizationId, id);
    if (!config) throw new Error("No se pudo releer la configuración tributaria guardada");
    return { estado: "guardado", config } as const;
  });
}

export function tokenRevisionFiscal(orderId: string, foto: FotografiaFiscal) {
  return tokenDeHuella(JSON.stringify([orderId, foto.zona, huellaMaterial(foto)]));
}

export async function vistaFiscalDeBorrador(
  tx: Transaccion, organizationId: string,
  order: { id: string; currency: string }, ahora: Date, promo: PromoPreviewDto | null,
): Promise<FiscalPedidoDto["preview"]> {
  const lineas = await lineasDePedidoParaPromo(tx, organizationId, order.id);
  if (!lineas.some((l) => l.periodosFiscales !== null)) return null;
  const contexto = await contextoFiscalDelNegocio(tx, organizationId);
  const evaluacion = evaluarFiscalPedido({ lineas, ...contexto, ahora, currency: order.currency, promo });
  if (evaluacion?.estado !== "revisable") return evaluacion;
  return { ...evaluacion, token: tokenRevisionFiscal(order.id, evaluacion.fotografia) };
}
