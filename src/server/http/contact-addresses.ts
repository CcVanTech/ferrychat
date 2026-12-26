import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { conSesion } from "@/server/http/compartido";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import {
  crearDireccion, direccionCrearSchema, direccionEditarSchema, editarDireccion, eliminarDireccion, listarDirecciones,
} from "@/server/contacts-addresses";

/** 087 — Direcciones de entrega del contacto. Detrás de `PEDIDOS=on` (404 sin la bandera). */

type Params = { params: Promise<{ id: string }> };
type ParamsDireccion = { params: Promise<{ id: string; addressId: string }> };

/** Mismos ids que genera `newId` (minúsculas, dígitos, `_`); acotados para no pasar basura a la consulta. */
const idRuta = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const paramsContacto = z.object({ id: idRuta });
const paramsDireccion = z.object({ id: idRuta, addressId: idRuta });
const parametrosInvalidos = () => apiError(422, "invalid_params", "Identificador inválido");

const noEncontrado = () => apiError(404, "not_found", "Contacto o dirección no encontrados");

export const GET = conSesion(async (session, _req: Request, ctx: Params) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const p = paramsContacto.safeParse(await ctx.params);
  if (!p.success) return parametrosInvalidos();
  const { id } = p.data;
  const addresses = await listarDirecciones(session.organizationId, id);
  if (!addresses) return noEncontrado();
  return Response.json({ addresses });
});

export const POST = conSesion(async (session, req: Request, ctx: Params) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const p = paramsContacto.safeParse(await ctx.params);
  if (!p.success) return parametrosInvalidos();
  const body = await parseBody(req, direccionCrearSchema);
  if (!body.ok) return body.response;
  const alta = await crearDireccion(session.organizationId, p.data.id, body.data);
  if (!alta) return noEncontrado();
  // 201 si se creó; 200 si ya existía una igual (el alta es idempotente).
  return Response.json({ address: alta.direccion, created: alta.creada }, { status: alta.creada ? 201 : 200 });
});

export const PATCH = conSesion(async (session, req: Request, ctx: ParamsDireccion) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const p = paramsDireccion.safeParse(await ctx.params);
  if (!p.success) return parametrosInvalidos();
  const { id, addressId } = p.data;
  const body = await parseBody(req, direccionEditarSchema);
  if (!body.ok) return body.response;
  const address = await editarDireccion(session.organizationId, id, addressId, body.data);
  if (!address) return noEncontrado();
  return Response.json({ address });
});

export const DELETE = conSesion(async (session, _req: Request, ctx: ParamsDireccion) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const p = paramsDireccion.safeParse(await ctx.params);
  if (!p.success) return parametrosInvalidos();
  const { id, addressId } = p.data;
  if (!(await eliminarDireccion(session.organizationId, id, addressId))) return noEncontrado();
  return Response.json({ ok: true });
});
