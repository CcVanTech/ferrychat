import { z } from "zod";
import { withAuth } from "@/lib/api";
import { exportarDatosPersonales } from "@/server/privacidad/datos";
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
 * 118 — Exportación individual y acotada en JSON descargable.
 * Solo Propietario/Administrador; identidad y organización salen de la sesión,
 * se audita sin PII y el archivo no se guarda en el servidor.
 */
export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  if (!puedeUsarPrivacidad(session)) {
    await registrarDenegacionPrivacidad(session, "privacidad.exportar");
    return errorPrivacidad(403, "forbidden", "No tienes permiso para esta operación");
  }
  const { id } = await ctx.params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) {
    return errorPrivacidad(404, "not_found", "Contacto no encontrado");
  }
  try {
    const resultado = await exportarDatosPersonales(session, parsed.data);
    if (!resultado.ok) {
      if (resultado.motivo === "no_autorizado") {
        return errorPrivacidad(403, "forbidden", "No tienes permiso para esta operación");
      }
      return errorPrivacidad(404, "not_found", "Contacto no encontrado");
    }
    return jsonPrivacidad(resultado.datos, 200, {
      "Content-Disposition": 'attachment; filename="datos-personales.json"',
    });
  } catch {
    return errorPrivacidad(500, "internal", "Error interno");
  }
});
