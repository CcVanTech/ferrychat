import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getBranding } from "@/server/branding";
import { createLeadForContact } from "@/server/inbox/lead-activity";

/**
 * Crea un trato nuevo desde el Pipeline («Nuevo trato»).
 *
 * Reutiliza `createLeadForContact` —la ÚNICA forma de que nazca un lead: el
 * cálculo de la posición, el `onConflictDoNothing` sobre `lead_contact_uq` y el
 * evento de nacimiento en la bitácora— y añade lo que aquella, por servir al
 * webhook, no verifica:
 *
 * - que el contacto y la etapa elegidos sean de ESTA organización (sin eso, un
 *   `contactId` o `stageId` de otro negocio pasaría la FK y crearíamos un trato
 *   apuntando a datos ajenos);
 * - que la etapa sea ABIERTA (un trato no puede nacer ganado ni perdido: perdido
 *   violaría `lse_loss_reason_ck` de la bitácora y dejaría un lead huérfano).
 *
 * El monto viaja en el MISMO INSERT que el alta (`createLeadForContact` lo
 * incluye): una sola escritura atómica, sin un UPDATE posterior que pueda fallar
 * a medias y dejar un trato sin monto con reintento en 409. El `stage_id` nunca
 * se escribe aquí: nace dentro de `createLeadForContact`, por la puerta de la
 * bitácora.
 */

export type CrearTratoInput = {
  organizationId: string;
  contactId: string;
  stageId: string;
  /** Centavos enteros; `null`/ausente = sin monto (que no es cero). */
  amountCents?: number | null;
  actorUserId?: string | null;
};

export type CrearTratoResult =
  | {
      ok: true;
      lead: {
        id: string;
        stageId: string;
        amountCents: number | null;
        currency: string | null;
      };
    }
  | {
      ok: false;
      reason:
        | "contact_not_found"
        | "stage_not_found"
        | "stage_not_open"
        | "lead_exists";
    };

export async function crearTrato(input: CrearTratoInput): Promise<CrearTratoResult> {
  const db = getDb();

  const contacto = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        input.organizationId,
        eq(schema.contact.id, input.contactId)
      )
    )
    .limit(1);
  if (!contacto[0]) return { ok: false, reason: "contact_not_found" };

  // Se pide también el `kind`: la etapa tiene que ser de la organización Y
  // abierta, y se valida ANTES de escribir nada para no dejar un lead huérfano.
  const etapa = await db
    .select({ id: schema.pipelineStage.id, kind: schema.pipelineStage.kind })
    .from(schema.pipelineStage)
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        input.organizationId,
        eq(schema.pipelineStage.id, input.stageId)
      )
    )
    .limit(1);
  if (!etapa[0]) return { ok: false, reason: "stage_not_found" };
  if (etapa[0].kind !== "open") return { ok: false, reason: "stage_not_open" };

  // La moneda se resuelve ANTES del alta: si `getBranding` falla, no hay trato
  // creado (nada a medias). Luego el monto nace dentro del mismo INSERT.
  let amountCents: number | null = null;
  let currency: string | null = null;
  if (input.amountCents != null) {
    amountCents = input.amountCents;
    currency = (await getBranding(input.organizationId)).currency;
  }

  const creado = await createLeadForContact({
    organizationId: input.organizationId,
    contactId: input.contactId,
    stageId: input.stageId,
    source: "dueno",
    actorUserId: input.actorUserId ?? null,
    amountCents,
    currency,
  });
  if (!creado) return { ok: false, reason: "lead_exists" };

  return {
    ok: true,
    lead: { id: creado.id, stageId: creado.stageId, amountCents, currency },
  };
}
