import { apiError, withAuth } from "@/lib/api";
import { getDb } from "@/lib/db";
import { demoDisponible, leerBodySeedDemo } from "@/lib/demos";
import { demoPorClave, isDomainEmpty, seedDemo } from "@/server/seed/demo";

export const dynamic = "force-dynamic";

/**
 * Carga un negocio demo (FR-075). Solo con la BD de dominio vacía — la
 * versión por script (`pnpm seed`) permite recargar con --force.
 * El body es opcional: `{ cliente?: "ferreteria" | "ferreteria-ec" | "agencia" }`;
 * sin él se carga la ferretería, como siempre.
 */
export const POST = withAuth(async (session, req: Request) => {
  if (!demoDisponible()) return new Response(null, { status: 404 });
  const body = leerBodySeedDemo(await req.text());
  if (!body.ok) {
    const detalle =
      body.error === "json_invalido"
        ? "El body debe ser JSON válido"
        : body.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    return apiError(422, "invalid_body", detalle);
  }
  const db = getDb();
  const empty = await isDomainEmpty(db, session.organizationId);
  if (!empty) {
    return apiError(
      409,
      "not_empty",
      "Ya hay datos en la organización; la demo solo se carga con la base vacía"
    );
  }
  const result = await seedDemo(db, session.organizationId, demoPorClave(body.data.cliente));
  return Response.json({ ok: true, ...result });
});
