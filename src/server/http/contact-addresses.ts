import { apiError, parseBody } from "@/lib/api";
import { conSesion } from "@/server/http/compartido";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import {
  crearDireccion, direccionCrearSchema, direccionEditarSchema, editarDireccion, eliminarDireccion, listarDirecciones,
} from "@/server/contacts-addresses";

/** 087 — Direcciones de entrega del contacto. Detrás de `PEDIDOS=on` (404 sin la bandera). */

type Params = { params: Promise<{ id: string }> };
type ParamsDireccion = { params: Promise<{ id: string; addressId: string }> };

const noEncontrado = () => apiError(404, "not_found", "Contacto o dirección no encontrados");

export const GET = conSesion(async (session, _req: Request, ctx: Params) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await ctx.params;
  const addresses = await listarDirecciones(session.organizationId, id);
  if (!addresses) return noEncontrado();
  return Response.json({ addresses });
});

export const POST = conSesion(async (session, req: Request, ctx: Params) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await ctx.params;
  const body = await parseBody(req, direccionCrearSchema);
  if (!body.ok) return body.response;
  const address = await crearDireccion(session.organizationId, id, body.data);
  if (!address) return noEncontrado();
  return Response.json({ address }, { status: 201 });
});

export const PATCH = conSesion(async (session, req: Request, ctx: ParamsDireccion) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id, addressId } = await ctx.params;
  const body = await parseBody(req, direccionEditarSchema);
  if (!body.ok) return body.response;
  const address = await editarDireccion(session.organizationId, id, addressId, body.data);
  if (!address) return noEncontrado();
  return Response.json({ address });
});

export const DELETE = conSesion(async (session, _req: Request, ctx: ParamsDireccion) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id, addressId } = await ctx.params;
  if (!(await eliminarDireccion(session.organizationId, id, addressId))) return noEncontrado();
  return Response.json({ ok: true });
});
