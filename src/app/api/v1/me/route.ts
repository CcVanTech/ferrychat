import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { banderaAusente } from "@/server/permisos/guardas";
import { definicionDeOperacion, expandirAlcances } from "@/lib/permisos/operaciones";
import { credencialPorValor, LIMITE_ENVIOS_POR_MINUTO, LIMITE_POR_MINUTO, withApiKey } from "@/server/api-v1/handler";

export const dynamic = "force-dynamic";

/**
 * Quién soy: la organización de la llave y lo que puede hacer. Es lo primero
 * que llama una integración (o un agente con MCP) para no adivinar.
 */
export const GET = withApiKey(null, async (session, req: Request) => {
  const valor = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const llave = await credencialPorValor(valor);
  const [org] = await getDb()
    .select({ id: schema.organization.id, slug: schema.organization.slug, name: schema.organization.name })
    .from(schema.organization)
    .where(eq(schema.organization.id, session.organizationId))
    .limit(1);
  const operaciones = (session.alcances ?? []).filter((op) =>
    !definicionDeOperacion(op).rutas.some(([, ruta]) => banderaAusente(`/api/${ruta}`)));
  return Response.json({
    organization: org ?? null,
    key: llave ? { id: llave.id, name: llave.name, prefix: llave.prefix, last4: llave.last4 } : null,
    /** `llave` (vk_) u `oauth` (una app conectada desde claude.ai, ChatGPT…). */
    credential: llave?.tipo ?? null,
    // Lo concedido que sigue sirviendo, con los nombres con que se concedió.
    scopes: (llave?.scopes ?? []).filter((s) => expandirAlcances([s]).some((op) => operaciones.includes(op))),
    /** 143 — Lo que se puede hacer HOY, operación por operación. */
    operations: operaciones,
    capabilities: session.capabilities ?? [],
    // 137 — Sin `read`, datos mínimos: la lista de permisos de la persona no sale.
    ...(session.efectivos && session.capabilities.includes("read") && { permissions: session.efectivos.permitidos }),
    limits: { requestsPerMinute: LIMITE_POR_MINUTO, sendsPerMinute: LIMITE_ENVIOS_POR_MINUTO },
  });
});
