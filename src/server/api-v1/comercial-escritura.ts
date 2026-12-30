import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { checkRateLimit } from "@/lib/rate-limit";
import type { Operacion } from "@/lib/permisos/operaciones";
import { actorDe, anotar, type Ejecutor, type Escritura } from "@/server/actividad/constancia";
import { getBranding } from "@/server/branding";
import { exigirPrecondicion } from "@/server/peticion-interna";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";
import { esFkDeCategoria, validarCategoriaDeArticulo } from "@/server/orders/categorias";
import { respuestaDeErrorDePedido } from "@/server/orders/errores";
import { idFamiliaSchema } from "@/server/orders/familia-id";
import { FamiliaInvalidaError } from "@/server/orders/familias";
import { patchPedidoSchema } from "@/server/orders/pedido-patch";
import { fechaEntregaSchema } from "@/server/orders/entrega";
import { aplicarCodigoEnBorrador } from "@/server/orders/promo";
import { createDraftOrder, createInventoryItem, editOrder, SkuDuplicadoError, updateInventoryItem } from "@/server/orders/service";
import { crearPromo, editarPromo, promoPorId, type ResultadoAdminPromo } from "@/server/promos";
import { crearPromoSchema, editarPromoSchema, idPromoSchema } from "@/server/promos-http";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { eq } from "drizzle-orm";
import { limitado, type ApiSession } from "./handler";
import { idSchema, personaVePrecios, promocionVisible, respuestaDePedido, rutaComercial } from "./comercial";
import { conIdempotencia } from "./idempotencia";

/**
 * 143 — Escrituras comerciales de la v1: borradores de pedido, productos y
 * promociones, sobre los mismos servicios que la pantalla. No confirman,
 * cancelan, cobran, envían ni tocan existencias, y no aceptan precios de
 * pedido, costos ni modalidad de cobro.
 */

export const ESCRITURAS_POR_MINUTO = 30;

type Contexto = { params: Promise<Record<string, string>> };
type Manejador = (session: ApiSession, req: Request, ctx: Contexto) => Promise<Response>;

/** Las escrituras tienen además su propio tope por credencial. */
function escrituraComercial(operacion: Operacion, handler: Manejador) {
  return rutaComercial(operacion, async (session, req, ctx) => {
    if (!session.credencial) return apiError(403, "forbidden", "Solo por llave o app conectada");
    const cupo = checkRateLimit(`api_v1_write:${session.credencial.id}`, { windowMs: 60_000, max: ESCRITURAS_POR_MINUTO });
    return cupo.allowed ? handler(session, req, ctx) : limitado();
  });
}

const idDe = async (ctx: Contexto) => idSchema.safeParse((await ctx.params).id);
const noEncontrado = (que: string) => apiError(404, "not_found", `${que} no existe en este negocio`);

// ---------- Pedidos en borrador ----------

const linea = z.strictObject({ inventoryItemId: idSchema, quantity: z.number().int().positive().max(100_000) });

export const pedidoNuevoSchema = z.strictObject({
  contactId: idSchema,
  lines: z.array(linea).min(1).max(100),
  deliveryType: z.enum(["retiro", "domicilio"]).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryAddressId: idSchema.optional(),
  deliveryDate: fechaEntregaSchema.optional(),
  note: z.string().trim().max(500).optional(),
});

/** El mismo contrato que la pantalla, sin la modalidad de cobro. */
export const pedidoCambiosSchema = patchPedidoSchema.safeExtend({ modalidad: z.never().optional() });

/** Constancia del borrador a nombre de la llave o app, en la misma transacción. */
const constanciaDePedido = (session: ApiSession, accion: "pedido.borrador_creado" | "pedido.borrador_editado") =>
  (tx: Ejecutor, id: string) => anotar(tx, {
    organizationId: session.organizationId, actor: actorDe(session), accion, objetivoTipo: "pedido", objetivoId: id,
  });

const errorDePedido = (error: unknown) => {
  const tipado = respuestaDeErrorDePedido(error);
  if (!tipado) throw error;
  return apiError(tipado.status, tipado.code, tipado.message);
};

export const CREAR_PEDIDO = escrituraComercial("orders.create", async (session, req) => {
  const body = await parseBody(req, pedidoNuevoSchema);
  if (!body.ok) return body.response;
  const { currency } = await getBranding(session.organizationId);
  return conIdempotencia({
    organizationId: session.organizationId, credentialId: session.credencial!.id, operacion: "orders.create",
    req, cuerpo: body.data,
    repetir: (id) => respuestaDePedido(session, id),
    crear: async (registrar) => {
      try {
        const pedido = await createDraftOrder(
          { ...body.data, organizationId: session.organizationId, currency },
          {
            alEscribir: async (tx, id) => {
              await registrar(tx, id);
              await constanciaDePedido(session, "pedido.borrador_creado")(tx, id);
            },
          },
        );
        if (!pedido) return apiError(422, "invalid_order", "Cliente o artículos inválidos");
        return respuestaDePedido(session, pedido.id, 201);
      } catch (error) {
        return errorDePedido(error);
      }
    },
  });
});

export const EDITAR_PEDIDO = escrituraComercial("orders.update", async (session, req, ctx) => {
  const id = await idDe(ctx);
  if (!id.success) return noEncontrado("El pedido");
  const body = await parseBody(req, pedidoCambiosSchema);
  if (!body.ok) return body.response;
  const { modalidad: _, ...patch } = body.data;
  const r = await editOrder(
    { organizationId: session.organizationId, orderId: id.data, actorUserId: session.userId, patch, soloBorrador: true },
    { alEscribir: constanciaDePedido(session, "pedido.borrador_editado") },
  );
  if (!r.ok) {
    if (r.reason === "not_found") return noEncontrado("El pedido");
    if (r.reason === "invalid_state") return apiError(409, "pedido_no_borrador", "Solo se puede editar un pedido en borrador");
    return apiError(r.reason === "field_locked" ? 409 : 422, r.reason, "El cambio no es válido para este pedido");
  }
  return respuestaDePedido(session, r.orderId);
});

export const codigoDePedidoSchema = z.strictObject({ code: z.string().trim().min(1).max(60).nullable() });

export const PROMO_DE_PEDIDO = escrituraComercial("promotions.apply", async (session, req, ctx) => {
  const id = await idDe(ctx);
  if (!id.success) return noEncontrado("El pedido");
  const body = await parseBody(req, codigoDePedidoSchema);
  if (!body.ok) return body.response;
  const r = await aplicarCodigoEnBorrador(
    { organizationId: session.organizationId, orderId: id.data, code: body.data.code },
    { alEscribir: constanciaDePedido(session, "pedido.borrador_editado") },
  );
  if (!r.ok) {
    if (r.reason === "promo_invalida") return apiError(422, r.reason, r.message, { motivo: r.motivo });
    return r.reason === "not_found"
      ? noEncontrado("El pedido")
      : apiError(409, r.reason, "Solo un pedido en borrador admite un código");
  }
  // Solo lo que se hizo: ver el pedido es otra operación.
  return Response.json({ orderId: id.data, code: r.code || null });
});

// ---------- Productos ----------

const campo = articuloPatchSchema.shape;

export const productoNuevoSchema = z.strictObject({
  sku: campo.sku.unwrap(),
  name: campo.name.unwrap(),
  unit: z.string().trim().min(1).max(32),
  priceMinor: campo.priceMinor.unwrap(),
  taxRateBps: campo.taxRateBps.default(null),
  description: campo.description,
  minimumStock: campo.minimumStock,
  categoryId: campo.categoryId,
  familyId: idFamiliaSchema.nullable().optional(),
});

const conAlgunCampo = (v: object) => Object.values(v).some((x) => x !== undefined);
const algo = { message: "Indica al menos un campo a cambiar" };

export const productoCambiosSchema = z.strictObject({
  sku: campo.sku, name: campo.name, description: campo.description, minimumStock: campo.minimumStock,
  categoryId: campo.categoryId, familyId: campo.familyId,
}).refine(conAlgunCampo, algo);

export const precioSchema = z.strictObject({ priceMinor: campo.priceMinor, taxRateBps: campo.taxRateBps })
  .refine(conAlgunCampo, algo);

async function respuestaDeProducto(session: ApiSession, itemId: string, status = 200) {
  const t = schema.inventoryItem;
  const [item] = await getDb().select().from(t).where(scoped(t.organizationId, session.organizationId, eq(t.id, itemId))).limit(1);
  if (!item) return noEncontrado("El producto");
  const conPrecios = await personaVePrecios(session);
  return Response.json({
    product: {
      id: item.id, sku: item.sku, name: item.name, unit: item.unit, description: item.description,
      active: item.active, categoryId: item.categoryId, familyId: item.familyId, minimumStock: item.minimumStock,
      ...(conPrecios ? { priceMinor: item.priceMinor, taxRateBps: item.taxRateBps } : {}),
    },
  }, { status });
}

/** Los errores de catálogo que el dominio conoce; null si es otro. */
function errorDeProducto(error: unknown): Response | null {
  if (error instanceof FamiliaInvalidaError) return apiError(422, "familia_invalida", error.message);
  if (error instanceof SkuDuplicadoError) return apiError(409, "sku_duplicado", "Ya existe otro artículo con ese SKU");
  if (esFkDeCategoria(error)) return apiError(422, "categoria_invalida", "La categoría no existe");
  return null;
}

async function categoriaRechazada(organizationId: string, categoryId: string | null | undefined, itemId?: string) {
  const r = await validarCategoriaDeArticulo({ organizationId, categoryId, itemId });
  if (r === "categoria_invalida") return apiError(422, r, "La categoría no existe");
  if (r === "categoria_inactiva") return apiError(422, r, "La categoría está desactivada");
  return null;
}

export const CREAR_PRODUCTO = escrituraComercial("products.create", async (session, req) => {
  const body = await parseBody(req, productoNuevoSchema);
  if (!body.ok) return body.response;
  const rechazo = await categoriaRechazada(session.organizationId, body.data.categoryId);
  if (rechazo) return rechazo;
  return conIdempotencia({
    organizationId: session.organizationId, credentialId: session.credencial!.id, operacion: "products.create",
    req, cuerpo: body.data,
    repetir: (id) => respuestaDeProducto(session, id),
    crear: async (registrar) => {
      try {
        const item = await createInventoryItem(
          { ...body.data, minimumStock: body.data.minimumStock ?? 0, stock: 0, organizationId: session.organizationId },
          session.userId,
          { actor: actorDe(session), alEscribir: registrar },
        );
        if (!item) return apiError(409, "sku_exists", "Ya existe un artículo con ese SKU");
        return respuestaDeProducto(session, item.id, 201);
      } catch (error) {
        const tipado = errorDeProducto(error);
        if (!tipado) throw error;
        return tipado;
      }
    },
  });
});

async function cambiarProducto(session: ApiSession, itemId: string, patch: z.output<typeof articuloPatchSchema>, escritura: Escritura) {
  try {
    const item = await updateInventoryItem(
      { organizationId: session.organizationId, itemId, patch, actorUserId: session.userId },
      { ...escritura, actor: actorDe(session) },
    );
    return item ? respuestaDeProducto(session, itemId) : noEncontrado("El producto");
  } catch (error) {
    const tipado = errorDeProducto(error);
    if (!tipado) throw error;
    return tipado;
  }
}

export const EDITAR_PRODUCTO = escrituraComercial("products.update", async (session, req, ctx) => {
  const id = await idDe(ctx);
  if (!id.success) return noEncontrado("El producto");
  const body = await parseBody(req, productoCambiosSchema);
  if (!body.ok) return body.response;
  const rechazo = await categoriaRechazada(session.organizationId, body.data.categoryId, id.data);
  return rechazo ?? cambiarProducto(session, id.data, body.data, {});
});

export const CAMBIAR_PRECIO = escrituraComercial("products.price_update", async (session, req, ctx) => {
  const id = await idDe(ctx);
  if (!id.success) return noEncontrado("El producto");
  const body = await parseBody(req, precioSchema);
  if (!body.ok) return body.response;
  return cambiarProducto(session, id.data, body.data, { antesDeEscribir: (tx) => exigirPrecondicion(req, tx) });
});

// ---------- Promociones ----------

const respuestaDePromo = (r: ResultadoAdminPromo, status = 200) =>
  r.ok
    ? Response.json({ promotion: { ...promocionVisible(r.promo), active: r.promo.active } }, { status })
    : apiError(r.status, r.code, r.message);

export const CREAR_PROMOCION = escrituraComercial("promotions.create", async (session, req) => {
  const body = await parseBody(req, crearPromoSchema);
  if (!body.ok) return body.response;
  return conIdempotencia({
    organizationId: session.organizationId, credentialId: session.credencial!.id, operacion: "promotions.create",
    req, cuerpo: body.data,
    repetir: async (id) => {
      const promo = await promoPorId(getDb(), session.organizationId, id);
      return promo ? respuestaDePromo({ ok: true, promo }) : noEncontrado("La promoción");
    },
    crear: async (registrar) => respuestaDePromo(
      await crearPromo(session.organizationId, session.userId, body.data, { actor: actorDe(session), alEscribir: registrar }),
      201,
    ),
  });
});

export const EDITAR_PROMOCION = escrituraComercial("promotions.update", async (session, req, ctx) => {
  const id = idPromoSchema.safeParse((await ctx.params).id);
  if (!id.success) return noEncontrado("La promoción");
  const body = await parseBody(req, editarPromoSchema);
  if (!body.ok) return body.response;
  return respuestaDePromo(await editarPromo(session.organizationId, session.userId, id.data, body.data, {
    actor: actorDe(session), antesDeEscribir: (tx) => exigirPrecondicion(req, tx),
  }));
});
