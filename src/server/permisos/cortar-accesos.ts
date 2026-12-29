import { eq, inArray, isNull } from "drizzle-orm";
import { schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { Transaccion } from "./acceso";

/** 129 — Todo lo que deja actuar en nombre de una persona: sesiones, llaves y apps conectadas. */
export async function cortarAccesos(tx: Transaccion, organizationId: string, userId: string): Promise<void> {
  const { session, apiKey, oauthGrant, oauthToken } = schema;
  const ahora = new Date();
  await tx.delete(session).where(eq(session.userId, userId));
  await tx.update(apiKey).set({ revokedAt: ahora })
    .where(scoped(apiKey.organizationId, organizationId, eq(apiKey.createdByUserId, userId), isNull(apiKey.revokedAt)));
  const apps = await tx.update(oauthGrant).set({ revokedAt: ahora })
    .where(scoped(oauthGrant.organizationId, organizationId, eq(oauthGrant.userId, userId)))
    .returning({ id: oauthGrant.id });
  if (apps.length === 0) return;
  await tx.update(oauthToken).set({ revokedAt: ahora })
    .where(scoped(oauthToken.organizationId, organizationId, inArray(oauthToken.grantId, apps.map((a) => a.id))));
}
