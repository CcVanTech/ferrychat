import { telefonoInternacional } from "@/lib/region";
import { conSesion } from "@/server/http/compartido";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { normalizeMx } from "@/lib/meta/client";
import { serializeContact } from "@/server/contacts";
import { listarDirectorio } from "@/server/contactos-directorio";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { permite } from "@/server/permisos/politica";
import { parsearListaPrioridades } from "@/lib/contactos-paginacion";

/**
 * 119 — Consulta de `GET /api/contacts`.
 *
 * `page` activa el modo paginado (25 por página, total filtrado, total general
 * y páginas). Sin `page`, la respuesta conserva EXACTAMENTE la forma histórica
 * `{ contacts, currency }` que consumen la API v1, el MCP y el resto.
 * El filtro de saldo y su importe requieren `pedidos.ver` (hoy los ve quien
 * puede ver Pedidos): sin permiso el filtro responde 403 y el importe no sale.
 */
export const consultaSchema = z.object({
  q: z.string().trim().max(120).optional(),
  stage: z.string().trim().max(120).optional(),
  archived: z.enum(["true", "false", "1", "0"]).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
  conSaldo: z.enum(["true", "false", "1", "0"]).optional(),
  priority: z
    .string()
    .trim()
    .regex(/^(?:(?:alta|media|baja|ninguna)(?:,(?:alta|media|baja|ninguna))*)?$/)
    .optional(),
});

function esVerdadero(valor: string | undefined): boolean {
  return valor === "true" || valor === "1";
}

export const GET = conSesion(async (session, req: Request) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = consultaSchema.safeParse(params);
  if (!parsed.success) return apiError(422, "invalid_query", "Parámetros de contactos inválidos");
  const { q, stage, archived, page, conSaldo, priority } = parsed.data;
  // Con política aplicada decide `pedidos.ver`, igual que en una sesión: la API
  // v1 y el MCP pasan por este mismo handler y no reciben el saldo sin permiso
  // (ninguna credencial obtiene `pedidos.ver` porque el catálogo no le declara
  // alcance). Sin política aplicada (`efectivos` ausente/null), `permite`
  // conserva el contrato histórico y el importe viaja como antes.
  const puedeVerSaldo = permite(session, "pedidos.ver");
  if (esVerdadero(conSaldo) && !puedeVerSaldo) {
    return apiError(403, "forbidden", "No tienes permiso para filtrar por saldo");
  }
  const filtros = {
    q: q?.trim() || undefined,
    stage: stage?.trim() || undefined,
    includeArchived: esVerdadero(archived),
    priority: parsearListaPrioridades(priority),
    conSaldo: esVerdadero(conSaldo),
    incluirSaldo: puedeVerSaldo,
  };
  if (page !== undefined) {
    const resultado = await listarDirectorio(session.organizationId, { ...filtros, pagina: page });
    return Response.json(resultado);
  }
  const resultado = await listarDirectorio(session.organizationId, filtros);
  return Response.json(resultado);
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /**
   * EXIGE código de país. Un número local crearía un contacto que jamás casaría
   * con los mensajes entrantes —Meta siempre manda la identidad completa— y el
   * dueño acabaría con dos fichas de la misma persona. Solo se completa el
   * número nacional de Ecuador, que empieza por 0 (`telefonoInternacional`).
   */
  phone: z
    .string()
    .trim()
    .regex(/^\d{7,15}$/, "Teléfono en dígitos, con código de país (ej. 593991234567)")
    .transform(telefonoInternacional),
  notes: z.string().max(4000).optional(),
  source: z.enum(["anuncio", "organico", "referido", "conocido", "otro"]).optional(),
  /** Etapa inicial del lead; si no viene, la primera abierta del tablero. */
  stageId: z.string().min(1).optional(),
});

export const POST = conSesion(async (session, req: Request) => {
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  // 003: la identidad WhatsApp se deriva del teléfono normalizado.
  const phone = normalizeMx(body.data.phone);
  const inserted = await db
    .insert(schema.contact)
    .values({
      id: newId("contact"),
      organizationId: session.organizationId,
      name: body.data.name,
      phone,
      waIdentity: phone,
      notes: body.data.notes ?? null,
      source: body.data.source ?? null,
    })
    // El canal entra en el target porque entra en el índice único desde 014
    // (`contact_org_channel_identity_uq`). Postgres exige que el ON CONFLICT
    // nombre EXACTAMENTE las columnas de un índice existente: sin `channel`,
    // el alta manual falla con "no unique or exclusion constraint matching".
    .onConflictDoNothing({
      target: [
        schema.contact.organizationId,
        schema.contact.channel,
        schema.contact.waIdentity,
      ],
    })
    .returning();
  if (!inserted[0]) {
    return apiError(409, "duplicate", "Ya existe un contacto con ese teléfono");
  }

  // Y su lead: un contacto sin lead es invisible en el Pipeline, que es la
  // pantalla donde se trabaja el embudo. Dar de alta a alguien y no verlo ahí
  // es la mitad de la función.
  const lead = await createLeadForContact({
    organizationId: session.organizationId,
    contactId: inserted[0].id,
    stageId: body.data.stageId,
    source: "dueno",
    actorUserId: session.userId,
  });
  if (!lead) {
    return apiError(
      422,
      "no_stage",
      "El tablero no tiene etapas abiertas donde colocar al prospecto"
    );
  }

  return Response.json(
    { contact: serializeContact(inserted[0]), lead: { id: lead.id } },
    { status: 201 }
  );
});
