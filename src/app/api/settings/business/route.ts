import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { PERMISOS_MIEMBRO } from "@/lib/permisos";
import { guardarAjustesNegocio, leerAjustesNegocio } from "@/server/business";

export const dynamic = "force-dynamic";

/** Cualquier miembro lee (las etiquetas y los cobros lo necesitan). */
export const GET = withAuth(async (session) => Response.json(await leerAjustesNegocio(session.organizationId)));

const texto = (n: number) => z.string().trim().max(n).nullable().optional();
const cuerpo = z.strictObject({
  taxId: texto(20), phone: texto(40), city: texto(120), address: texto(200),
  defaultTaxBps: z.number().int().min(0).max(10_000).optional(),
  paymentMethods: z.array(z.enum(["efectivo", "transferencia", "tarjeta"])).min(1).optional(),
  transferInfo: texto(300),
  reminderDays: z.number().int().min(1).max(90).nullable().optional(),
  labelFormat: z.enum(["a4", "termica"]).optional(),
  labelPerSheet: z.number().int().min(4).max(16).optional(),
  labelShowPhone: z.boolean().optional(),
  labelShowBalance: z.boolean().optional(),
  memberPerms: z.strictObject(Object.fromEntries(PERMISOS_MIEMBRO.map(([k]) => [k, z.boolean()])) as Record<string, z.ZodBoolean>).optional(),
});

export const PUT = withAuth(async (session, request: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo el propietario cambia los ajustes");
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  await guardarAjustesNegocio(session.organizationId, parsed.data as Parameters<typeof guardarAjustesNegocio>[1]);
  return Response.json(await leerAjustesNegocio(session.organizationId));
});
