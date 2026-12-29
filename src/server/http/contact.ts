import { conSesion } from "@/server/http/compartido";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  contactosConLaCedula,
  getContactById,
  getContactStage,
  serializeContact,
} from "@/server/contacts";
import { upsertFicha } from "@/server/bot/ficha";
import { extrasDeContacto, veCedula, veDatosDeContacto } from "@/server/contactos-acceso";
import { camposDeContacto } from "@/lib/datos-contacto";
import { pauseConversations } from "@/server/contacts-import";
import { bloqueoModuloAgente } from "@/server/agent/http";
import { ORIGENES_CONTACTO } from "@/lib/origen-contacto";
import { cuentaComoAnuncio } from "@/lib/anuncios";
import {
  anuncioDelContacto,
  repararImagenSiFalta,
} from "@/server/attribution/store";


type Params = { params: Promise<{ id: string }> };

export const GET = conSesion(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const contact = await getContactById(session.organizationId, id);
  if (!contact) return apiError(404, "not_found", "Contacto no encontrado");
  const [stageRow, anuncio] = await Promise.all([
    getContactStage(session.organizationId, id),
    anuncioDelContacto(session.organizationId, id),
  ]);
  // 018 — Sin imagen todavía: se reintenta en segundo plano y llega por SSE.
  if (anuncio && !anuncio.imageAssetId) {
    repararImagenSiFalta(session.organizationId, id);
  }
  return Response.json({
    contact: serializeContact(contact, null, null, cuentaComoAnuncio(anuncio), extrasDeContacto(session)),
    // 018 — de qué anuncio llegó, o null si escribió por su cuenta.
    anuncio,
    stage: stageRow
      ? {
          id: stageRow.stage.id,
          name: stageRow.stage.name,
          position: stageRow.stage.position,
          kind: stageRow.stage.kind,
        }
      : null,
    lead: stageRow ? { id: stageRow.lead.id } : null,
  });
});

/** Cuerpo de `PATCH /api/contacts/[id]` (y de la v1). Exportado para probarlo. */
export const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  notes: z.string().max(4000).nullable().optional(),
  /** 027 — El agente no le responde a esta persona; se lleva a su conversación. */
  aiPaused: z.boolean().optional(),
  archived: z.boolean().optional(),
  /** 087 — De dónde llegó el cliente (PROV-04); null lo deja sin dato. */
  origin: z.enum(ORIGENES_CONTACTO).nullable().optional(),
  /**
   * Parche de la ficha: solo las claves que cambian. `null` borra una clave.
   * No es un reemplazo — el agente sigue escribiendo mientras el dueño
   * corrige, y mandar la ficha entera haría que el último en guardar le
   * borrara lo recién descubierto al otro.
   */
  ficha: z.record(z.string(), z.unknown()).optional(),
  /** 133 — Solo una sesión; por llave u OAuth se ignoran. */
  ...camposDeContacto,
});

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  // 2.2 — Pausar/reanudar la IA de un contacto es una acción de IA: sin módulo
  // activado no existe (404). El resto de la ficha sigue igual.
  if (body.data.aiPaused !== undefined) {
    const bloqueo = await bloqueoModuloAgente(session.organizationId);
    if (bloqueo) return bloqueo;
  }

  // La ficha va por su propia puerta —la MISMA que usa el cerebro externo en
  // `PUT /api/bot/ficha`— para heredar el merge y las cotas. Escribirla aquí
  // con un `set` plano sería un segundo camino con otras reglas.
  if (body.data.ficha !== undefined) {
    const res = await upsertFicha({
      organizationId: session.organizationId,
      contactId: id,
      ficha: body.data.ficha,
    });
    if (!res) return apiError(404, "not_found", "Contacto no encontrado");
  }

  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (body.data.name !== undefined) {
    set.name = body.data.name;
    // Lo escribio una persona: a partir de aqui WhatsApp ya no lo pisa (#51).
    set.nameSource = "manual";
  }
  if (body.data.notes !== undefined) set.notes = body.data.notes;
  if (body.data.archived !== undefined) {
    set.archivedAt = body.data.archived ? new Date() : null;
  }
  if (body.data.aiPaused !== undefined) set.aiPaused = body.data.aiPaused;
  if (body.data.origin !== undefined) set.origin = body.data.origin;
  if (veDatosDeContacto(session)) {
    if (body.data.email !== undefined) set.email = body.data.email;
    if (body.data.city !== undefined) set.city = body.data.city;
  }
  const cedula = veCedula(session) ? body.data.cedula : undefined;
  if (cedula !== undefined) set.nationalId = cedula;

  const db = getDb();
  const updated = await db
    .update(schema.contact)
    .set(set)
    .where(
      scoped(
        schema.contact.organizationId,
        session.organizationId,
        eq(schema.contact.id, id)
      )
    )
    .returning();
  if (!updated[0]) return apiError(404, "not_found", "Contacto no encontrado");
  // 027: la pausa se lleva a la conversación que ya exista; sin esto no
  // tendría efecto hasta que naciera otra.
  if (body.data.aiPaused !== undefined) {
    await pauseConversations(session.organizationId, [id], body.data.aiPaused);
  }
  const anuncio = await anuncioDelContacto(session.organizationId, id);
  const repetida = cedula ? await contactosConLaCedula(session.organizationId, cedula, id) : [];
  return Response.json({
    contact: serializeContact(updated[0], null, null, cuentaComoAnuncio(anuncio), extrasDeContacto(session)),
    ...(repetida.length ? { cedulaRepetida: repetida } : {}),
  });
});
