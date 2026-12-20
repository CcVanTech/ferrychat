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
 * webhook, no verifica: que el contacto y la etapa elegidos sean de ESTA
 * organización. Sin esa comprobación, un `contactId` o `stageId` de otro
 * negocio pasaría la FK (los ids son globales) y crearíamos un trato apuntando
 * a datos ajenos. El `stage_id` nunca se escribe aquí: nace dentro de
 * `createLeadForContact`, por la puerta de la bitácora.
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
      reason: "contact_not_found" | "stage_not_found" | "lead_exists";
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

  const etapa = await db
    .select({ id: schema.pipelineStage.id })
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

  const creado = await createLeadForContact({
    organizationId: input.organizationId,
    contactId: input.contactId,
    stageId: input.stageId,
    source: "dueno",
    actorUserId: input.actorUserId ?? null,
  });
  if (!creado) return { ok: false, reason: "lead_exists" };

  // El monto viaja DESPUÉS de nacer: `createLeadForContact` no lo conoce. La
  // escritura va en su propia función para no meter el `stageId` del retorno
  // junto a un `update(schema.lead)` (el guardarraíl escanea ese patrón).
  let amountCents: number | null = null;
  let currency: string | null = null;
  if (input.amountCents != null) {
    amountCents = input.amountCents;
    currency = (await getBranding(input.organizationId)).currency;
    await anotarMonto(input.organizationId, creado.id, amountCents, currency);
  }

  return {
    ok: true,
    lead: { id: creado.id, stageId: creado.stageId, amountCents, currency },
  };
}

/** Escribe el monto de un trato recién nacido. No toca `stage_id`. */
async function anotarMonto(
  organizationId: string,
  leadId: string,
  amountCents: number,
  currency: string
): Promise<void> {
  const db = getDb();
  await db
    .update(schema.lead)
    .set({ amountCents, currency, updatedAt: new Date() })
    .where(scoped(schema.lead.organizationId, organizationId, eq(schema.lead.id, leadId)));
}
