import { apiError, parseBody } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { contactosACsv } from "@/lib/contactos-csv";
import { parsearListaPrioridades } from "@/lib/contactos-paginacion";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { z } from "zod";
import { anotarExportacion } from "@/server/actividad/exportacion";
import { businessTimezone } from "@/server/analytics/period";
import { puedeExportarContactos, veCedula } from "@/server/contactos-acceso";
import { filasParaExportar } from "@/server/contactos-directorio";
import { consultaSchema, esVerdadero } from "@/server/http/contacts";
import { respuestaCsv } from "@/server/orders/respuesta-csv";
import { permite } from "@/server/permisos/politica";

/**
 * 133 — `POST /api/contacts/export.csv`, con los filtros de la pantalla en el
 * cuerpo: la búsqueda puede ser una cédula y no debe quedar en una URL.
 */
export async function exportarContactos(session: SessionContext, req: Request): Promise<Response> {
  if (!puedeExportarContactos(session)) return apiError(403, "forbidden", "No tienes permiso para exportar contactos");
  const body = await parseBody(req, z.record(z.string(), z.string()));
  if (!body.ok) return body.response;
  const parsed = consultaSchema.safeParse(body.data);
  if (!parsed.success) return apiError(422, "invalid_query", "Parámetros de contactos inválidos");
  const { q, stage, archived, conSaldo, priority } = parsed.data;
  if (esVerdadero(conSaldo) && !permite(session, "pedidos.ver")) {
    return apiError(403, "forbidden", "No tienes permiso para filtrar por saldo");
  }
  const conCedula = veCedula(session);
  const filas = await filasParaExportar(session.organizationId, {
    q: q?.trim() || undefined,
    stage: stage?.trim() || undefined,
    includeArchived: esVerdadero(archived),
    priority: parsearListaPrioridades(priority),
    conSaldo: esVerdadero(conSaldo),
    buscarCedula: conCedula,
  });
  const csv = contactosACsv(filas.map(({ contact, ciudad }) => ({
    id: contact.id,
    name: contact.name,
    phone: contact.phone,
    cedula: contact.nationalId,
    email: contact.email,
    city: contact.city ?? ciudad,
  })), conCedula);
  // Si no se puede anotar, el archivo no sale.
  await anotarExportacion(session, "contactos", csv);
  return respuestaCsv(csv, nombreArchivoConFecha("contactos", new Date(), await businessTimezone(session.organizationId)));
}
