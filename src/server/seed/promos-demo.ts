import { schema, type Ejecutor } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { normalizarCodigo } from "@/lib/promos";
import type { DemoPromo } from "./demos/tipos";

type PromoResuelta = Omit<DemoPromo, "familia"> & { familyId: string | null };

/**
 * Fixture, no una puerta de administración: solo lo llama el seed, dentro de su
 * transacción, y solo inserta. `crearPromo` abre la suya con `getDb()` y deja
 * auditoría, así que no sirve aquí. El runtime sigue usando server/promos.ts.
 */
export async function sembrarPromos(
  db: Ejecutor, organizationId: string, timeZone: string | undefined, promos: PromoResuelta[],
  fecha: (dias: number) => string | null, actorUserId: string | undefined, alta: Date,
): Promise<void> {
  for (const promo of promos) {
    const id = newId("promoCode");
    const code = normalizarCodigo(promo.code);
    await db.insert(schema.promoCode).values({
      id, organizationId, code, codeKey: code, description: promo.description, network: promo.network,
      kind: "percent", percentBps: promo.percentBps, appliesToAll: !promo.familyId,
      validFrom: fecha(promo.desdeDias), validTo: fecha(promo.hastaDias), timeZone,
      maxUses: promo.maxUses, createdByUserId: actorUserId, updatedByUserId: actorUserId,
      createdAt: alta, updatedAt: alta,
    });
    if (promo.familyId) await db.insert(schema.promoCodeFamily).values({
      organizationId, promoId: id, familyId: promo.familyId,
    });
  }
}
