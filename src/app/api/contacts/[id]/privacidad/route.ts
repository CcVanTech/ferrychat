import { z } from "zod";
import { withAuth } from "@/lib/api";
import { permite } from "@/server/permisos/politica";
import { obtenerVistaPreviaPrivacidad } from "@/server/privacidad/datos";
import {
  errorPrivacidad,
  jsonPrivacidad,
  puedeUsarPrivacidad,
  registrarDenegacionPrivacidad,
} from "@/server/privacidad/guardia";

export const dynamic = "force-dynamic";

const idSchema = z
  .string()
  .regex(/^[A-Za-z0-9_.:-]{1,160}$/, "Identificador no válido");

type Params = { params: Promise<{ id: string }> };

/**
 * 118 — Vista previa real de privacidad para un contacto de la sesión.
 * Solo Propietario/Administrador (guardia compartida). Sin PII en la salida,
 * sin caché y sin ejecutar ningún tratamiento.
 */
export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  if (!puedeUsarPrivacidad(session) || !permite(session, "contactos.ver")) {
    await registrarDenegacionPrivacidad(session, "privacidad.vista_previa");
    return errorPrivacidad(403, "forbidden", "No tienes permiso para esta operación");
  }
  const { id } = await ctx.params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) {
    return errorPrivacidad(404, "not_found", "Contacto no encontrado");
  }
  try {
    const resultado = await obtenerVistaPreviaPrivacidad(session, parsed.data);
    if (!resultado.ok) {
      if (resultado.motivo === "no_autorizado") {
        return errorPrivacidad(403, "forbidden", "No tienes permiso para esta operación");
      }
      return errorPrivacidad(404, "not_found", "Contacto no encontrado");
    }
    return jsonPrivacidad(resultado.vista);
  } catch {
    return errorPrivacidad(500, "internal", "Error interno");
  }
});
