import { and, desc, eq, ilike, inArray, isNotNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgTable, type PgColumn } from "drizzle-orm/pg-core";
import {
  claveGrupo,
  codificarCursor,
  leerCursor,
  AREAS_ACTIVIDAD,
  type AreaActividad,
  type ConsultaActividad,
  type CursorActividad,
  type EventoNegocio,
  type PaginaActividad,
} from "@/lib/actividad";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { agruparActividad, etiquetaPermiso, fraseDeGrupo, intentoDe, type EventoActividad } from "@/lib/equipo-vista";
import { fechaCivil, fechaCivilEnZona, hoyEnZona, partesCiviles, sumarDiasCiviles } from "@/lib/fechas";
import { enmascararCorreo, enmascararTelefono } from "@/lib/log-seguro";
import { formatMoneyCents } from "@/lib/money";
import { ACCIONES_AUDITORIA, type AccionAuditoria } from "@/lib/permisos/auditoria";
import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";
import { esPerfilSistema } from "@/lib/permisos/perfiles";
import { businessTimezone } from "@/server/analytics/period";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";

/**
 * 124 — Lectura unificada de la actividad. Cada fuente se consulta con su
 * límite y sus nombres resueltos en la misma consulta (sin N+1); se mezclan por
 * (hora, fuente, id). Los textos libres (motivos, notas, referencias) no se
 * seleccionan nunca. Quien llama ya exigió `auditoria.ver`.
 */

/** Un nombre que en realidad es (o contiene) un teléfono o un correo sale enmascarado. */
export function nombreSeguro(nombre: string): string {
  return nombre
    .replace(/[^\s@<>()]+@[^\s@<>()]+/g, (c) => enmascararCorreo(c))
    .replace(/\+?\d(?:[\s().-]*\d){6,}/g, (t) => enmascararTelefono(t));
}

const o = schema.customerOrder;
const c = schema.contact;
const u = schema.user;
const item = schema.inventoryItem;
const aud = schema.authorizationAudit;

/** Área de cada acción de la auditoría; `Record` obliga a clasificar las nuevas. */
export const AREA_DE_ACCION: Record<AccionAuditoria, AreaActividad> = {
  "acceso.cuenta_creada": "equipo",
  "acceso.persona_retirada": "equipo",
  "acceso.cuenta_reactivada": "equipo",
  "acceso.contrasena_restablecida": "equipo",
  "acceso.contrasena_cambiada": "equipo",
  "acceso.perfil_creado": "equipo",
  "acceso.perfil_editado": "equipo",
  "acceso.perfil_borrado": "equipo",
  "acceso.perfil_asignado": "equipo",
  "acceso.perfil_desasignado": "equipo",
  "acceso.excepcion_creada": "equipo",
  "acceso.excepcion_cambiada": "equipo",
  "acceso.excepcion_retirada": "equipo",
  "acceso.ultimo_propietario_intento": "equipo",
  "migracion.asignada": "equipo",
  "migracion.sin_asignar": "equipo",
  "migracion.revision_confirmada": "equipo",
  "autorizacion.denegada": "equipo",
  "autorizacion.politica_aplicada": "equipo",
  "devolucion.registrar": "pedidos",
  "devolucion.anular": "pedidos",
  "pedido.autorizacion_costo": "pedidos",
  "pedido.borrador_creado": "pedidos",
  "pedido.borrador_editado": "pedidos",
  "precio.autorizacion_bajo_costo": "inventario",
  "precio.autorizacion_revocada": "inventario",
  "privacidad.exportar": "contactos",
  "privacidad.vista_previa": "contactos",
  "privacidad.eliminar_contacto": "contactos",
  "articulo.creado": "inventario",
  "articulo.editado": "inventario",
  "articulo.precio_cambiado": "inventario",
  "articulo.costo_cambiado": "inventario",
  "articulo.archivado": "inventario",
  "articulo.eliminado": "inventario",
  "conversacion.eliminada": "contactos",
  "datos.exportados": "configuracion",
  "datos.importados": "configuracion",
  "ajustes.cambiados": "configuracion",
  "canal.cambiado": "configuracion",
  "llave.creada": "configuracion",
  "llave.revocada": "configuracion",
  "agente.activado": "configuracion",
  "articulo.impuestos_programados": "inventario",
  "categoria.creada": "inventario",
  "categoria.editada": "inventario",
  "categoria.eliminada": "inventario",
  "familia.creada": "inventario",
  "familia.editada": "inventario",
  "familia.eliminada": "inventario",
  "promocion.creada": "pedidos",
  "promocion.editada": "pedidos",
  "promocion.activada": "pedidos",
  "promocion.desactivada": "pedidos",
  "promocion.eliminada": "pedidos",
  "etapa.creada": "pipeline",
  "etapa.editada": "pipeline",
  "etapa.eliminada": "pipeline",
  "app.revocada": "configuracion",
  "plantilla.creada": "configuracion",
  "respuesta.creada": "configuracion",
  "respuesta.editada": "configuracion",
  "respuesta.eliminada": "configuracion",
  "conocimiento.creado": "configuracion",
  "conocimiento.editado": "configuracion",
  "conocimiento.eliminado": "configuracion",
};

const ACCIONES_IMPORTANTES: AccionAuditoria[] = [
  "acceso.persona_retirada", "acceso.cuenta_reactivada", "acceso.contrasena_restablecida",
  ...ACCIONES_AUDITORIA.filter((a) => a.startsWith("acceso.") || a.startsWith("precio.") || a.startsWith("llave.")),
  "autorizacion.denegada", "autorizacion.politica_aplicada", "pedido.autorizacion_costo",
  "privacidad.exportar", "privacidad.eliminar_contacto", "articulo.precio_cambiado", "articulo.costo_cambiado",
  "articulo.eliminado", "articulo.archivado", "conversacion.eliminada", "datos.exportados",
  "articulo.impuestos_programados", "categoria.eliminada", "familia.eliminada", "promocion.eliminada",
  "etapa.eliminada", "app.revocada", "respuesta.eliminada", "conocimiento.eliminado",
];

type Filtros = {
  org: string;
  zona: string;
  limite: number;
  cursor: CursorActividad | null;
  persona?: string;
  area?: AreaActividad;
  desde: string | null;
  hasta: string | null;
  importantes: boolean;
  q?: string;
  pedidos: boolean;
};

/** Cuánto puede alargarse una página para no partir un grupo. */
const TOPE_DE_GRUPO = 200;

type Fila = { hora: string; fuente: number; evento: EventoNegocio; audit?: EventoActividad };

/** Hora como texto con microsegundos: es la llave del orden y del cursor. */
const horaDe = (col: PgColumn) => sql<string>`to_char(${col}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`;

function patron(q: string): string {
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`;
}

/** Condiciones comunes a todas las fuentes: cursor, periodo (zona del negocio), persona y búsqueda. */
function comunes(
  f: Filtros,
  fuente: number,
  t: { hora: PgColumn; id: PgColumn; actor: PgColumn; busqueda: (PgColumn | SQL)[] }
): (SQL | undefined)[] {
  const limite = (dia: string) => sql`((${dia}::date)::timestamp at time zone ${f.zona}) at time zone 'UTC'`;
  let posicion: SQL | undefined;
  if (f.cursor) {
    const ts = sql`${f.cursor.hora}::timestamp`;
    posicion =
      fuente < f.cursor.fuente ? sql`${t.hora} <= ${ts}`
      : fuente > f.cursor.fuente ? sql`${t.hora} < ${ts}`
      : or(sql`${t.hora} < ${ts}`, and(sql`${t.hora} = ${ts}`, lt(t.id, f.cursor.id)));
  }
  return [
    posicion,
    f.desde ? sql`${t.hora} >= ${limite(f.desde)}` : undefined,
    f.hasta ? sql`${t.hora} < ${limite(sumarDiasCiviles(f.hasta, 1) ?? f.hasta)}` : undefined,
    f.persona ? eq(t.actor, f.persona) : undefined,
    f.q ? or(...[u.name, ...t.busqueda].map((col) => ilike(col, patron(f.q!)))) : undefined,
  ];
}

/** Quién hizo algo; si la fuente no lo dice, «No consta». */
function quienDe(nombre: string | null, userId: string | null): string {
  if (nombre) return nombreSeguro(nombre);
  return userId ? "Alguien que ya no está" : "No consta";
}

function frase(quien: string, verbo: string, resto: string): string {
  return quien === "No consta" ? `No consta quién ${verbo} ${resto}.` : `${quien} ${verbo} ${resto}.`;
}

const dinero = (centavos: number, moneda: string) => formatMoneyCents(centavos, moneda) ?? "";
const pedidoDe = (contacto: string | null) => (contacto ? `el pedido de ${nombreSeguro(contacto)}` : "un pedido");
const enlacePedido = (id: string) => ({ href: `/orders#pedido=${encodeURIComponent(id)}`, etiqueta: "Abrir pedido" });
const enlaceArticulo = (id: string) => ({ href: `/inventory#articulo=${encodeURIComponent(id)}`, etiqueta: "Abrir artículo" });

const ESTADO: Record<string, string> = {
  borrador: "Borrador", confirmado: "Confirmado", preparando: "Preparando", entregado: "Entregado", cancelado: "Cancelado",
};
const CAMBIO: Record<string, string> = {
  direccion: "la dirección", fecha: "la fecha", nota: "la nota", tipo: "el tipo de entrega", lineas: "los productos",
  modalidad: "la modalidad de cobro", responsable_cobro: "el responsable de cobro",
};

async function estados(f: Filtros): Promise<Fila[]> {
  const e = schema.orderStatusEvent;
  const filas = await getDb()
    .select({ hora: horaDe(e.occurredAt), id: e.id, de: e.fromStatus, a: e.toStatus, actorId: e.actorUserId, nombre: u.name, pedido: e.orderId, contacto: c.name })
    .from(e)
    .innerJoin(o, and(eq(o.id, e.orderId), eq(o.organizationId, f.org)))
    .leftJoin(c, and(eq(c.id, o.contactId), eq(c.organizationId, f.org)))
    .leftJoin(u, eq(u.id, e.actorUserId))
    .where(scoped(e.organizationId, f.org,
      f.importantes ? eq(e.toStatus, "cancelado") : undefined,
      ...comunes(f, 1, { hora: e.occurredAt, id: e.id, actor: e.actorUserId, busqueda: [c.name] })))
    .orderBy(desc(e.occurredAt), desc(e.id))
    .limit(f.limite + 1);
  return filas.map((r) => {
    const quien = quienDe(r.nombre, r.actorId);
    const texto = r.de === null ? frase(quien, "creó", pedidoDe(r.contacto))
      : frase(quien, "cambió", `el estado en ${pedidoDe(r.contacto)}`);
    return { hora: r.hora, fuente: 1, evento: {
      id: r.id, hora: `${r.hora}Z`, area: "pedidos", quien, frase: texto, titulo: r.de === null ? "Creó un pedido" : "Cambió el estado",
      ...(r.de ? { antes: ESTADO[r.de], despues: ESTADO[r.a] } : {}),
      ...(r.a === "cancelado" ? { importante: true as const } : {}),
      enlace: enlacePedido(r.pedido),
    } };
  });
}

async function cambios(f: Filtros): Promise<Fila[]> {
  const e = schema.orderChangeEvent;
  const filas = await getDb()
    .select({ hora: horaDe(e.occurredAt), id: e.id, kind: e.kind, actorId: e.actorUserId, nombre: u.name, pedido: e.orderId, contacto: c.name })
    .from(e)
    .innerJoin(o, and(eq(o.id, e.orderId), eq(o.organizationId, f.org)))
    .leftJoin(c, and(eq(c.id, o.contactId), eq(c.organizationId, f.org)))
    .leftJoin(u, eq(u.id, e.actorUserId))
    .where(scoped(e.organizationId, f.org,
      // Los abonos salen de `order_payment`, que además tiene el importe.
      and(ne(e.kind, "abono_registrado"), ne(e.kind, "abono_anulado")),
      f.importantes ? eq(e.kind, "devolucion_anulada") : undefined,
      ...comunes(f, 2, { hora: e.occurredAt, id: e.id, actor: e.actorUserId, busqueda: [c.name] })))
    .orderBy(desc(e.occurredAt), desc(e.id))
    .limit(f.limite + 1);
  return filas.map((r) => {
    const quien = quienDe(r.nombre, r.actorId);
    const en = `en ${pedidoDe(r.contacto)}`;
    const texto =
      r.kind === "devolucion_registrada" ? frase(quien, "registró", `una devolución ${en}`)
      : r.kind === "devolucion_anulada" ? frase(quien, "anuló", `una devolución ${en}`)
      : frase(quien, "cambió", `${CAMBIO[r.kind] ?? "un dato"} ${en}`);
    return { hora: r.hora, fuente: 2, evento: {
      id: r.id, hora: `${r.hora}Z`, area: "pedidos", quien, frase: texto,
      titulo: r.kind === "devolucion_registrada" ? "Registró una devolución" : r.kind === "devolucion_anulada" ? "Anuló una devolución" : "Cambió un pedido",
      ...(r.kind === "devolucion_anulada" ? { importante: true as const } : {}),
      enlace: enlacePedido(r.pedido),
    } };
  });
}

/** Un abono da dos hechos: registrarlo (fuente 3) y, si pasó, anularlo (fuente 4). */
async function abonos(f: Filtros, anulados: boolean): Promise<Fila[]> {
  if (f.importantes && !anulados) return [];
  const e = schema.orderPayment;
  const col = anulados ? e.voidedAt : e.createdAt;
  const actor = anulados ? e.voidedByUserId : e.createdByUserId;
  const fuente = anulados ? 4 : 3;
  const filas = await getDb()
    .select({ hora: horaDe(col), id: e.id, importe: e.amountMinor, moneda: o.currency, actorId: actor, nombre: u.name, pedido: e.orderId, contacto: c.name })
    .from(e)
    .innerJoin(o, and(eq(o.id, e.orderId), eq(o.organizationId, f.org)))
    .leftJoin(c, and(eq(c.id, o.contactId), eq(c.organizationId, f.org)))
    .leftJoin(u, eq(u.id, actor))
    .where(scoped(e.organizationId, f.org,
      anulados ? isNotNull(e.voidedAt) : undefined,
      ...comunes(f, fuente, { hora: col, id: e.id, actor, busqueda: [c.name] })))
    .orderBy(desc(col), desc(e.id))
    .limit(f.limite + 1);
  return filas.map((r) => {
    const quien = quienDe(r.nombre, r.actorId);
    return { hora: r.hora, fuente, evento: {
      id: `${r.id}${anulados ? ":anulado" : ""}`, hora: `${r.hora}Z`, area: "pedidos", quien,
      titulo: anulados ? "Anuló un abono" : "Registró un abono",
      frase: frase(quien, anulados ? "anuló" : "registró", `un abono de ${dinero(r.importe, r.moneda)} en ${pedidoDe(r.contacto)}`),
      ...(anulados ? { importante: true as const } : {}),
      enlace: enlacePedido(r.pedido),
    } };
  });
}

async function movimientos(f: Filtros): Promise<Fila[]> {
  if (f.importantes) return [];
  const e = schema.inventoryMovement;
  const filas = await getDb()
    .select({ hora: horaDe(e.createdAt), id: e.id, kind: e.kind, delta: e.quantityDelta, queda: e.stockAfter, actorId: e.actorUserId, nombre: u.name, articuloId: e.inventoryItemId, articulo: item.name, unidad: item.unit })
    .from(e)
    .innerJoin(item, and(eq(item.id, e.inventoryItemId), eq(item.organizationId, f.org)))
    .leftJoin(u, eq(u.id, e.actorUserId))
    .where(scoped(e.organizationId, f.org,
      ...comunes(f, 5, { hora: e.createdAt, id: e.id, actor: e.actorUserId, busqueda: [item.name] })))
    .orderBy(desc(e.createdAt), desc(e.id))
    .limit(f.limite + 1);
  return filas.map((r) => {
    const quien = quienDe(r.nombre, r.actorId);
    const verbo = r.kind === "ajuste" ? "ajustó" : r.kind === "confirmacion" ? "descontó" : "devolvió";
    return { hora: r.hora, fuente: 5, evento: {
      id: r.id, hora: `${r.hora}Z`, area: "inventario", quien,
      titulo: r.kind === "ajuste" ? "Ajustó existencias" : r.kind === "confirmacion" ? "Descontó existencias" : "Devolvió existencias",
      frase: frase(quien, verbo, `existencias de ${nombreSeguro(r.articulo)}`),
      antes: `${r.queda - r.delta} ${r.unidad}`, despues: `${r.queda} ${r.unidad}`,
      enlace: enlaceArticulo(r.articuloId),
    } };
  });
}

async function etapas(f: Filtros): Promise<Fila[]> {
  if (f.importantes) return [];
  const e = schema.leadStageEvent;
  const filas = await getDb()
    .select({ hora: horaDe(e.occurredAt), id: e.id, de: e.fromStageName, a: e.toStageName, origen: e.source, sembrado: e.approximate, actorId: e.actorUserId, nombre: u.name, contacto: c.name })
    .from(e)
    .leftJoin(c, and(eq(c.id, e.contactId), eq(c.organizationId, f.org)))
    .leftJoin(u, eq(u.id, e.actorUserId))
    .where(scoped(e.organizationId, f.org,
      // Las fechas sembradas por la migración no son actividad observada.
      eq(e.approximate, false),
      ...comunes(f, 6, { hora: e.occurredAt, id: e.id, actor: e.actorUserId, busqueda: [c.name, e.toStageName] })))
    .orderBy(desc(e.occurredAt), desc(e.id))
    .limit(f.limite + 1);
  return filas.map((r) => {
    const quien = r.nombre || r.actorId ? quienDe(r.nombre, r.actorId)
      : r.origen === "bot" ? "Agente de IA"
      : r.origen === "sistema" || r.origen === "migracion" ? "Sistema" : "No consta";
    const trato = r.contacto ? `el trato de ${nombreSeguro(r.contacto)}` : "un trato";
    return { hora: r.hora, fuente: 6, evento: {
      id: r.id, hora: `${r.hora}Z`, area: "pipeline", quien,
      titulo: r.de === null ? "Creó un trato" : "Movió de etapa",
      frase: r.de === null ? frase(quien, "creó", trato) : frase(quien, "movió de etapa", trato),
      ...(r.de ? { antes: nombreSeguro(r.de) } : {}), despues: nombreSeguro(r.a),
    } };
  });
}

async function consentimientos(f: Filtros): Promise<Fila[]> {
  if (f.importantes) return [];
  const e = schema.contactConsentEvent;
  const filas = await getDb()
    .select({ hora: horaDe(e.registradoEn), id: e.id, estado: e.estado, actorId: e.registradoPor, nombre: u.name, contacto: c.name })
    .from(e)
    .leftJoin(c, and(eq(c.id, e.contactId), eq(c.organizationId, f.org)))
    .leftJoin(u, eq(u.id, e.registradoPor))
    .where(scoped(e.organizationId, f.org,
      ...comunes(f, 7, { hora: e.registradoEn, id: e.id, actor: e.registradoPor as unknown as PgColumn, busqueda: [c.name] })))
    .orderBy(desc(e.registradoEn), desc(e.id))
    .limit(f.limite + 1);
  return filas.map((r) => {
    const quien = quienDe(r.nombre, r.actorId);
    const de = r.contacto ? ` de ${nombreSeguro(r.contacto)}` : " de un contacto";
    return { hora: r.hora, fuente: 7, evento: {
      id: r.id, hora: `${r.hora}Z`, area: "contactos", quien,
      titulo: r.estado === "otorgado" ? "Registró un permiso de promociones" : "Registró una retirada de permiso",
      frase: frase(quien, "registró", `${r.estado === "otorgado" ? "el permiso" : "la retirada del permiso"} de promociones${de}`),
    } };
  });
}

const SECCION: Record<string, string> = {
  empresa: "Empresa", pagos: "Pagos", cobro: "la modalidad de cobro", impresion: "Impresión", marca: "Marca",
  apariencia: "Apariencia", ia: "IA", anuncios: "Anuncios", agenda: "Agenda", zoom: "Zoom", google: "Google",
  webhook: "Webhook", agente: "Agente", zona: "Zona horaria",
};
const CANAL: Record<string, string> = { whatsapp: "WhatsApp", instagram: "Instagram", messenger: "Messenger", tiktok: "TikTok" };
const DATOS: Record<string, string> = {
  inventario: "el inventario", movimientos: "los movimientos de inventario",
  respaldo_inventario: "un respaldo de inventario", contactos: "contactos",
};

type Detalle = Record<string, unknown> | null;
const num = (d: Detalle, k: string) => (typeof d?.[k] === "number" ? (d[k] as number) : null);

const TITULO: Record<AccionAuditoria, string> = {
  "acceso.cuenta_creada": "Creó una cuenta",
  "acceso.persona_retirada": "Quitó del equipo",
  "acceso.cuenta_reactivada": "Volvió a añadir",
  "acceso.contrasena_restablecida": "Restableció una contraseña",
  "acceso.contrasena_cambiada": "Cambió su contraseña",
  "acceso.perfil_creado": "Creó un perfil",
  "acceso.perfil_editado": "Editó un perfil",
  "acceso.perfil_borrado": "Borró un perfil",
  "acceso.perfil_asignado": "Asignó un perfil",
  "acceso.perfil_desasignado": "Retiró un perfil",
  "acceso.excepcion_creada": "Cambió excepciones",
  "acceso.excepcion_cambiada": "Cambió excepciones",
  "acceso.excepcion_retirada": "Cambió excepciones",
  "acceso.ultimo_propietario_intento": "Intentó cambiar al último propietario",
  "migracion.asignada": "Asignó un perfil al actualizar",
  "migracion.sin_asignar": "Dejó a alguien sin perfil",
  "migracion.revision_confirmada": "Confirmó la revisión de perfiles",
  "autorizacion.denegada": "Intento rechazado",
  "autorizacion.politica_aplicada": "Aplicó los permisos",
  "devolucion.registrar": "Registró una devolución",
  "devolucion.anular": "Anuló una devolución",
  "pedido.autorizacion_costo": "Autorizó un pedido bajo costo",
  "pedido.borrador_creado": "Creó un borrador de pedido",
  "pedido.borrador_editado": "Editó un borrador de pedido",
  "precio.autorizacion_bajo_costo": "Autorizó un precio bajo costo",
  "precio.autorizacion_revocada": "Revocó una autorización de precio",
  "privacidad.exportar": "Exportó datos de un contacto",
  "privacidad.vista_previa": "Consultó datos de un contacto",
  "privacidad.eliminar_contacto": "Eliminó un contacto",
  "articulo.creado": "Creó un artículo",
  "articulo.editado": "Editó un artículo",
  "articulo.precio_cambiado": "Cambió el precio o IVA",
  "articulo.costo_cambiado": "Cambió el costo",
  "articulo.archivado": "Archivó un artículo",
  "articulo.eliminado": "Eliminó un artículo",
  "conversacion.eliminada": "Eliminó una conversación",
  "datos.exportados": "Exportó datos",
  "datos.importados": "Importó datos",
  "ajustes.cambiados": "Cambió los ajustes",
  "canal.cambiado": "Cambió un canal",
  "llave.creada": "Creó una llave de API",
  "llave.revocada": "Revocó una llave de API",
  "agente.activado": "Activó el agente de IA",
  "articulo.impuestos_programados": "Programó impuestos",
  "app.revocada": "Revocó una app conectada",
  "plantilla.creada": "Creó una plantilla",
  "categoria.creada": "Creó una categoría",
  "categoria.editada": "Editó una categoría",
  "categoria.eliminada": "Eliminó una categoría",
  "familia.creada": "Creó una familia",
  "familia.editada": "Editó una familia",
  "familia.eliminada": "Eliminó una familia",
  "promocion.creada": "Creó una promoción",
  "promocion.editada": "Editó una promoción",
  "promocion.activada": "Activó una promoción",
  "promocion.desactivada": "Desactivó una promoción",
  "promocion.eliminada": "Eliminó una promoción",
  "etapa.creada": "Creó una etapa",
  "etapa.editada": "Editó una etapa",
  "etapa.eliminada": "Eliminó una etapa",
  "respuesta.creada": "Creó una respuesta rápida",
  "respuesta.editada": "Editó una respuesta rápida",
  "respuesta.eliminada": "Eliminó una respuesta rápida",
  "conocimiento.creado": "Creó conocimiento del agente",
  "conocimiento.editado": "Editó conocimiento del agente",
  "conocimiento.eliminado": "Eliminó conocimiento del agente",
};

/** Acciones sobre algo con nombre: verbo, sustantivo y artículo indefinido. */
const SOBRE: Partial<Record<AccionAuditoria, [verbo: string, con: string, sin: string]>> = {
  "categoria.creada": ["creó", "la categoría", "una categoría"],
  "categoria.editada": ["editó", "la categoría", "una categoría"],
  "categoria.eliminada": ["eliminó", "la categoría", "una categoría"],
  "familia.creada": ["creó", "la familia", "una familia"],
  "familia.editada": ["editó", "la familia", "una familia"],
  "familia.eliminada": ["eliminó", "la familia", "una familia"],
  "promocion.creada": ["creó", "la promoción", "una promoción"],
  "promocion.editada": ["editó", "la promoción", "una promoción"],
  "promocion.activada": ["activó", "la promoción", "una promoción"],
  "promocion.desactivada": ["desactivó", "la promoción", "una promoción"],
  "promocion.eliminada": ["eliminó", "la promoción", "una promoción"],
  "etapa.creada": ["creó", "la etapa", "una etapa"],
  "etapa.editada": ["editó", "la etapa", "una etapa"],
  "etapa.eliminada": ["eliminó", "la etapa", "una etapa"],
  "respuesta.creada": ["creó", "la respuesta rápida", "una respuesta rápida"],
  "respuesta.editada": ["editó", "la respuesta rápida", "una respuesta rápida"],
  "respuesta.eliminada": ["eliminó", "la respuesta rápida", "una respuesta rápida"],
  "conocimiento.creado": ["creó", "una entrada del conocimiento", "una entrada del conocimiento"],
  "conocimiento.editado": ["editó", "una entrada del conocimiento", "una entrada del conocimiento"],
  "conocimiento.eliminado": ["eliminó", "una entrada del conocimiento", "una entrada del conocimiento"],
};

export type AccionLeida = {
  accion: AccionAuditoria;
  denegada: boolean;
  quien: string;
  permiso?: string | null;
  /** Nombre (ya enmascarado) de lo que se tocó, si todavía existe. */
  nombre?: string | null;
  despues?: Detalle;
  /** Lo que usan las frases de Equipo. */
  audit?: EventoActividad;
};

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** La frase de una acción de la auditoría. Pura: una prueba la recorre con todo el catálogo. */
export function describirAccion(a: AccionLeida): { titulo: string; frase: string; permiso?: string } {
  const titulo = TITULO[a.accion];
  if (a.denegada) {
    const intento = a.permiso ? etiquetaPermiso(a.permiso) : mayuscula(intentoDe(a.accion) ?? "una acción sin permiso");
    return { titulo: "Intento rechazado", permiso: intento, frase: `Se rechazó a ${a.quien}: «${intento}»` };
  }
  const { quien, despues = null, nombre } = a;
  const de = (verbo: string, resto: string) => ({ titulo, frase: frase(quien, verbo, resto) });
  const articulo = nombre ?? "un artículo que ya no está";
  const sobre = SOBRE[a.accion];
  if (sobre) return de(sobre[0], nombre ? `${sobre[1]} «${nombre}»` : sobre[2]);
  switch (a.accion) {
    case "articulo.creado": return de("creó", `el artículo ${articulo}`);
    case "articulo.editado": return de("editó", `el artículo ${articulo}`);
    case "articulo.archivado": return de("archivó", `el artículo ${articulo}`);
    case "articulo.eliminado": return de("eliminó", `el artículo ${articulo}`);
    case "articulo.precio_cambiado": return de("cambió", `el precio o IVA de ${articulo}`);
    case "articulo.costo_cambiado": return de("cambió", `el costo de ${articulo}`);
    case "articulo.impuestos_programados": return de("programó", `los impuestos de ${articulo}`);
    case "conversacion.eliminada": return de("eliminó", `una conversación${nombre ? ` (${nombre})` : ""}`);
    case "datos.exportados":
    case "datos.importados": {
      const n = num(despues, "cantidad");
      // El número y su palabra no se separan al partir la línea.
      return de(a.accion === "datos.exportados" ? "exportó" : "importó",
        `${DATOS[String(despues?.tipoDatos)] ?? "datos"}${n === null ? "" : ` (${n}\u00a0${n === 1 ? "registro" : "registros"})`}`);
    }
    case "ajustes.cambiados": return de("cambió", `los ajustes de ${SECCION[String(despues?.seccion)] ?? "el negocio"}`);
    case "canal.cambiado": return de("cambió", `el canal ${CANAL[String(despues?.canal)] ?? ""}`.trim());
    case "llave.creada": return de("creó", "una llave de API");
    case "llave.revocada": return de("revocó", "una llave de API");
    case "app.revocada": return de("revocó", "una app conectada");
    case "plantilla.creada": return de("creó", "una plantilla");
    case "agente.activado": return de("activó", "el agente de IA");
    case "precio.autorizacion_bajo_costo": return de("autorizó", `un precio por debajo del costo${nombre ? ` en ${nombre}` : ""}`);
    default:
      return { titulo, frase: fraseDeGrupo([a.audit ?? {
        accion: a.accion, permiso: a.permiso ?? null, resultado: "permitido", antes: null, despues, actor: quien,
      }]) };
  }
}

/** Nombres de lo que la constancia solo guarda por id; una consulta por tipo presente. */
async function nombresDeObjetivos(org: string, filas: { objetivoTipo: string | null; objetivoId: string | null }[]) {
  const nombres = new Map<string, string>();
  const tablas = {
    categoria: [schema.inventoryCategory, schema.inventoryCategory.name],
    familia: [schema.inventoryFamily, schema.inventoryFamily.name],
    promocion: [schema.promoCode, schema.promoCode.code],
    etapa: [schema.pipelineStage, schema.pipelineStage.name],
    respuesta: [schema.quickReply, schema.quickReply.atajo],
  } as const;
  for (const [tipo, [tabla, columna]] of Object.entries(tablas)) {
    const ids = filas.filter((r) => r.objetivoTipo === tipo && r.objetivoId).map((r) => r.objetivoId!);
    if (!ids.length) continue;
    const leidos = await getDb().select({ id: tabla.id, nombre: columna }).from(tabla)
      .where(scoped(tabla.organizationId, org, inArray(tabla.id, ids)));
    for (const x of leidos) nombres.set(x.id, nombreSeguro(x.nombre));
  }
  return nombres;
}

/** El nombre de categorías, familias, etapas, promociones y respuestas, para poder buscarlos. */
function nombreDelObjetivo(org: string): SQL {
  const de = (tabla: AnyPgTable, id: PgColumn, organizacion: PgColumn, nombre: PgColumn) =>
    sql`(select ${nombre} from ${tabla} where ${id} = ${aud.targetId} and ${organizacion} = ${org})`;
  const { inventoryCategory: cat, inventoryFamily: fam, pipelineStage: eta, promoCode: pro, quickReply: res } = schema;
  return sql`coalesce(${de(cat, cat.id, cat.organizationId, cat.name)}, ${de(fam, fam.id, fam.organizationId, fam.name)},
    ${de(eta, eta.id, eta.organizationId, eta.name)}, ${de(pro, pro.id, pro.organizationId, pro.code)},
    ${de(res, res.id, res.organizationId, res.atajo)})`;
}

async function auditoria(f: Filtros): Promise<Fila[]> {
  const acciones = ACCIONES_AUDITORIA.filter(
    (a) =>
      (!f.area || AREA_DE_ACCION[a] === f.area) &&
      (f.pedidos || (AREA_DE_ACCION[a] !== "pedidos" && AREA_DE_ACCION[a] !== "inventario"))
  );
  if (!acciones.length) return [];
  const autor = alias(schema.member, "autor");
  const destino = alias(schema.member, "destino");
  // 129 — Quien ya no está conserva su nombre.
  const retirado = alias(schema.removedMember, "retirado");
  const persona = alias(u, "persona");
  const perfil = schema.permissionProfile;
  const filas = await getDb()
    .select({
      hora: horaDe(aud.createdAt), id: aud.id, actorTipo: aud.actorType, actorId: aud.actorId, accion: aud.action,
      permiso: aud.permissionKey, resultado: aud.result, objetivoTipo: aud.targetType, objetivoId: aud.targetId,
      antes: aud.before, despues: aud.after, nombre: u.name, persona: persona.name, perfil: perfil.name,
      articulo: item.name, contacto: c.name, pedido: o.id,
    })
    .from(aud)
    // El actor solo se nombra si pertenece (o perteneció por esta fila) a este negocio.
    .leftJoin(autor, and(eq(autor.userId, aud.actorId), eq(autor.organizationId, f.org)))
    .leftJoin(u, and(eq(u.id, aud.actorId), or(
      isNotNull(autor.userId),
      sql`exists (select 1 from ${schema.removedMember} where ${schema.removedMember.userId} = ${u.id} and ${schema.removedMember.organizationId} = ${f.org})`,
    )))
    .leftJoin(destino, and(eq(destino.id, aud.targetId), eq(destino.organizationId, f.org)))
    .leftJoin(retirado, and(eq(retirado.memberId, aud.targetId), eq(retirado.organizationId, f.org)))
    .leftJoin(persona, sql`${persona.id} = coalesce(${destino.userId}, ${retirado.userId})`)
    .leftJoin(perfil, and(eq(perfil.organizationId, f.org),
      sql`${perfil.id} = coalesce(${aud.after}->>'perfilId', ${aud.before}->>'perfilId', case when ${aud.targetType} = 'perfil' then ${aud.targetId} end)`))
    .leftJoin(item, and(eq(item.id, aud.targetId), eq(item.organizationId, f.org)))
    .leftJoin(c, and(eq(c.id, aud.targetId), eq(c.organizationId, f.org)))
    .leftJoin(o, and(eq(o.id, aud.targetId), eq(o.organizationId, f.org)))
    .where(scoped(aud.organizationId, f.org,
      inArray(aud.action, acciones),
      // Con el módulo apagado tampoco salen sus exportaciones, importaciones ni ajustes.
      f.pedidos ? undefined : sql`coalesce(${aud.after}->>'tipoDatos', ${aud.after}->>'seccion', '') not in
        ('inventario', 'movimientos', 'respaldo_inventario', 'pagos', 'cobro', 'impresion', 'empresa')`,
      // Una devolución hecha ya sale de `order_change_event`.
      sql`not (${aud.action} like 'devolucion.%' and ${aud.result} = 'permitido')`,
      f.importantes ? or(inArray(aud.action, ACCIONES_IMPORTANTES), eq(aud.result, "denegado")) : undefined,
      ...comunes(f, 8, { hora: aud.createdAt, id: aud.id, actor: aud.actorId, busqueda: [persona.name, item.name, c.name, perfil.name, nombreDelObjetivo(f.org)] })))
    .orderBy(desc(aud.createdAt), desc(aud.id))
    .limit(f.limite + 1);

  const nombres = await nombresDeObjetivos(f.org, filas);
  const moneda = filas.some((r) => r.accion.startsWith("articulo.")) ? (await getBranding(f.org)).currency : "USD";

  return filas.map((r) => {
    const accion = r.accion as AccionAuditoria;
    const antes = r.antes as Detalle;
    const despues = r.despues as Detalle;
    const quien = r.nombre ? nombreSeguro(r.nombre)
      : r.actorTipo === "sistema" ? "Sistema"
      : r.actorTipo === "bot" ? "Agente de IA"
      : r.actorTipo === "llave" || r.actorTipo === "oauth" ? "API"
      : r.actorId ? "Alguien que ya no está" : "No consta";
    const clavePerfil = String((despues ?? antes)?.perfilSistema ?? "");
    const audit: EventoActividad = {
      accion, permiso: r.permiso, resultado: r.resultado, antes, despues, createdAt: r.hora, actorTipo: r.actorTipo,
      actorId: r.actorId, objetivoId: r.objetivoId,
      actor: quien === "Sistema" ? "El sistema" : quien === "No consta" ? "Alguien" : quien,
      persona: r.objetivoTipo === "membresia" && r.persona ? nombreSeguro(r.persona) : null,
      perfil: esPerfilSistema(clavePerfil) ? ETIQUETA_PERFIL_SISTEMA[clavePerfil] : r.perfil ? nombreSeguro(r.perfil) : null,
    };
    const nombre = r.objetivoTipo === "articulo" ? r.articulo : r.objetivoTipo === "contacto" ? r.contacto : null;
    const texto = describirAccion({
      accion, denegada: r.resultado === "denegado", quien, permiso: r.permiso, despues, audit,
      nombre: nombre ? nombreSeguro(nombre) : (r.objetivoId && nombres.get(r.objetivoId)) || null,
    });
    const evento: EventoNegocio = {
      id: r.id, hora: `${r.hora}Z`, area: AREA_DE_ACCION[accion] ?? "configuracion", quien, ...texto,
      ...(r.resultado === "denegado" ? { rechazado: true as const } : {}),
      ...(r.resultado === "denegado" || ACCIONES_IMPORTANTES.includes(accion) ? { importante: true as const } : {}),
    };
    if (r.objetivoTipo === "articulo" && r.articulo && f.pedidos) evento.enlace = enlaceArticulo(r.objetivoId!);
    if (r.objetivoTipo === "pedido" && r.pedido && f.pedidos) evento.enlace = enlacePedido(r.pedido);
    const importes = accion === "articulo.precio_cambiado" ? "precioCentavos" : accion === "articulo.costo_cambiado" ? "costoCentavos" : null;
    if (importes && r.resultado === "permitido") {
      const partes = (d: Detalle) => {
        const valor = num(d, importes);
        const iva = num(d, "ivaPb");
        return [valor === null ? null : dinero(valor, moneda), iva === null ? null : `IVA ${iva / 100} %`].filter(Boolean).join(" · ");
      };
      if (partes(antes)) evento.antes = partes(antes);
      if (partes(despues)) evento.despues = partes(despues);
    }
    return { hora: r.hora, fuente: 8, evento, audit };
  });
}

function rango(p: ConsultaActividad, zona: string): { desde: string | null; hasta: string | null } {
  const hoy = hoyEnZona(new Date(), zona);
  const hace = (n: number) => sumarDiasCiviles(hoy, -n) ?? hoy;
  const { anio, mes } = partesCiviles(hoy)!;
  switch (p.periodo) {
    case "hoy": return { desde: hoy, hasta: hoy };
    case "ayer": return { desde: hace(1), hasta: hace(1) };
    case "7d": return { desde: hace(6), hasta: hoy };
    case "mes": return { desde: fechaCivil(anio, mes, 1), hasta: hoy };
    case "mes-pasado": {
      const fin = sumarDiasCiviles(fechaCivil(anio, mes, 1), -1)!;
      return { desde: `${fin.slice(0, 8)}01`, hasta: fin };
    }
    case "personalizado": {
      const valida = (d?: string) => (d && partesCiviles(d) ? d : null);
      return { desde: valida(p.desde), hasta: valida(p.hasta) };
    }
    default: return { desde: null, hasta: null };
  }
}

/** Orden total: hora y fuente descendentes; dentro de una fuente manda el SQL (orden estable). */
function mezclar(a: Fila, b: Fila): number {
  return a.hora === b.hora ? b.fuente - a.fuente : a.hora < b.hora ? 1 : -1;
}

/** Las excepciones guardadas en una misma transacción se leen en una sola frase. */
function juntarLotes(filas: Fila[]): EventoNegocio[] {
  const conAudit = filas.map((f, i) => ({ ...(f.audit ?? { accion: `fila-${i}`, permiso: null, resultado: "", antes: null, despues: null }), fila: f }));
  return agruparActividad(conAudit).map((grupo) => {
    const [primero] = grupo;
    const evento = primero!.fila.evento;
    return grupo.length > 1 ? { ...evento, frase: fraseDeGrupo(grupo) } : evento;
  });
}

export async function listarActividad(organizationId: string, p: ConsultaActividad): Promise<PaginaActividad> {
  const zona = await businessTimezone(organizationId);
  const pedidos = pedidosEnabled();
  const f: Filtros = {
    org: organizationId, zona, pedidos, limite: p.limite,
    cursor: p.cursor ? leerCursor(p.cursor) : null,
    persona: p.persona || undefined, area: p.area, importantes: p.importantes === "1", q: p.q || undefined,
    ...rango(p, zona),
  };
  const de = (area: AreaActividad, activa = true) => activa && (!f.area || f.area === area);
  const leer = async (limite: number) => {
    const x = { ...f, limite };
    const consultas: Promise<Fila[]>[] = [auditoria(x)];
    if (de("pedidos", pedidos)) consultas.push(estados(x), cambios(x), abonos(x, false), abonos(x, true));
    if (de("inventario", pedidos)) consultas.push(movimientos(x));
    if (de("pipeline")) consultas.push(etapas(x));
    if (de("contactos")) consultas.push(consentimientos(x));
    return (await Promise.all(consultas)).flat().sort(mezclar);
  };
  const clave = (x: Fila) => claveGrupo(x.evento, fechaCivilEnZona(x.evento.hora, zona) ?? "");
  // La página no corta un grupo: se alarga hasta donde acaba, con un tope.
  let todas: Fila[];
  let corte: number;
  for (let tramo = p.limite; ; tramo *= 2) {
    todas = await leer(tramo);
    corte = Math.min(p.limite, todas.length);
    while (corte > 0 && corte < Math.min(tramo, todas.length) && clave(todas[corte]!) === clave(todas[corte - 1]!)) corte++;
    if (corte < tramo || todas.length <= corte || tramo >= TOPE_DE_GRUPO) break;
  }
  const pagina = todas.slice(0, corte);
  const ultima = pagina.at(-1);
  const respuesta: PaginaActividad = {
    eventos: juntarLotes(pagina),
    siguiente: todas.length > corte && ultima
      ? codificarCursor({ hora: ultima.hora, fuente: ultima.fuente, id: ultima.evento.id.replace(/:anulado$/, "") })
      : null,
  };
  if (!p.cursor) {
    // También quien ya no está: sus cambios se siguen pudiendo filtrar.
    const personas = await getDb()
      .select({ id: u.id, nombre: u.name })
      .from(u)
      .where(or(
        sql`exists (select 1 from ${schema.member} where ${schema.member.userId} = ${u.id} and ${schema.member.organizationId} = ${organizationId})`,
        sql`exists (select 1 from ${schema.removedMember} where ${schema.removedMember.userId} = ${u.id} and ${schema.removedMember.organizationId} = ${organizationId})`,
      ))
      .orderBy(u.name)
      .limit(200);
    respuesta.personas = personas.map((x) => ({ id: x.id, nombre: nombreSeguro(x.nombre) }));
    respuesta.areas = AREAS_ACTIVIDAD.filter((a) => pedidos || (a !== "pedidos" && a !== "inventario"));
  }
  return respuesta;
}
