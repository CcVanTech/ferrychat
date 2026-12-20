import { conSesion } from "@/server/http/compartido";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { crearTrato } from "@/server/leads/crear-trato";

const createSchema = z.object({
  contactId: z.string().min(1),
  stageId: z.string().min(1),
  /** Monto en centavos enteros; `null`/ausente = sin monto. */
  amountCents: z.number().int().min(0).max(1_000_000_000_00).nullable().optional(),
});

export const POST = conSesion(async (session, req: Request) => {
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const res = await crearTrato({
    organizationId: session.organizationId,
    contactId: body.data.contactId,
    stageId: body.data.stageId,
    amountCents: body.data.amountCents ?? null,
    actorUserId: session.userId,
  });

  if (!res.ok) {
    if (res.reason === "contact_not_found") {
      return apiError(404, "contact_not_found", "Contacto no encontrado");
    }
    if (res.reason === "stage_not_found") {
      return apiError(422, "invalid_stage", "Etapa inexistente");
    }
    if (res.reason === "stage_not_open") {
      return apiError(422, "invalid_stage", "El trato solo puede crearse en una etapa abierta");
    }
    return apiError(409, "lead_exists", "Este contacto ya tiene un trato en el Pipeline");
  }

  return Response.json({ lead: res.lead }, { status: 201 });
});
