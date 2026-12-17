import { sesionPuede } from "@/server/business";
import { MENSAJE_SIN_PERMISO } from "@/lib/permisos";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { crearPromo, listarPromos } from "@/server/promos";
import { respuestaDePromo } from "@/server/promos-respuesta";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => Response.json({ promos: await listarPromos(session.organizationId) }));

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
export const cuerpoPromo = z.strictObject({
  code: z.string().trim().min(2).max(30),
  description: z.string().trim().max(200).nullable().optional(),
  network: z.string().trim().max(30).nullable().optional(),
  kind: z.enum(["percent", "fixed"]),
  valueMinor: z.number().int().min(1).max(100_000_000),
  appliesToAll: z.boolean(),
  itemIds: z.array(z.string().min(1)).max(500),
  familyIds: z.array(z.string().min(1)).max(200).default([]),
  validFrom: fecha,
  validTo: fecha,
  maxUses: z.number().int().min(1).max(1_000_000).nullable().optional(),
  active: z.boolean(),
}).refine((v) => v.kind !== "percent" || v.valueMinor <= 10_000, { message: "El porcentaje no puede pasar de 100" })
  .refine((v) => v.appliesToAll || v.itemIds.length > 0 || v.familyIds.length > 0, { message: "Elige al menos un producto o una familia" });

export const POST = withAuth(async (session, request: Request) => {
  if (!(await sesionPuede(session, "codigos"))) return apiError(403, "forbidden", MENSAJE_SIN_PERMISO);
  const parsed = await parseBody(request, cuerpoPromo);
  if (!parsed.ok) return parsed.response;
  return respuestaDePromo(session.organizationId, await crearPromo(session.organizationId, parsed.data), 201);
});
