import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { esquemaSolicitudCopia } from "@/lib/privacidad-exportacion";
import { mismoOrigen } from "@/server/oauth/puerta";
import { permite } from "@/server/permisos/politica";
import { exportarDatosPersonales } from "@/server/privacidad/datos";
import {
  cabecerasNoStore,
  errorPrivacidad,
  puedeUsarPrivacidad,
  registrarDenegacionPrivacidad,
} from "@/server/privacidad/guardia";

export const dynamic = "force-dynamic";

const idSchema = z
  .string()
  .regex(/^[A-Za-z0-9_.:-]{1,160}$/, "Identificador no válido");

type Params = { params: Promise<{ id: string }> };

/**
 * 118 — Copia parcial de datos personales. Solo POST de sesión con origen de
 * la instancia, guardia Propietario/Administrador, cuerpo estricto y auditoría
 * obligatoria antes de entregar. El antiguo GET quedó eliminado (sin bypass):
 * la ruta solo exporta POST y no se amplía a v1, bot ni MCP.
 */
export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  if (!mismoOrigen(req)) {
    return errorPrivacidad(403, "invalid_origin", "Origen no autorizado");
  }
  if (!puedeUsarPrivacidad(session) || !permite(session, "contactos.ver")) {
    await registrarDenegacionPrivacidad(session, "privacidad.exportar");
    return errorPrivacidad(403, "forbidden", "No tienes permiso para esta operación");
  }
  const { id } = await ctx.params;
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) {
    return errorPrivacidad(404, "not_found", "Contacto no encontrado");
  }
  const body = await parseBody(req, esquemaSolicitudCopia);
  if (!body.ok) return body.response;
  try {
    const resultado = await exportarDatosPersonales(session, parsedId.data, {
      formato: body.data.formato,
      motivo: body.data.motivo,
    });
    if (!resultado.ok) {
      if (resultado.motivo === "no_autorizado") {
        return errorPrivacidad(403, "forbidden", "No tienes permiso para esta operación");
      }
      if (resultado.motivo === "pdf_caracter_no_soportado") {
        return errorPrivacidad(
          422,
          "pdf_caracter_no_soportado",
          "El PDF no puede representar todos los caracteres de este contacto sin cambiarlos. Genera la copia en formato JSON."
        );
      }
      return errorPrivacidad(404, "not_found", "Contacto no encontrado");
    }
    return new Response(resultado.contenido, {
      status: 200,
      headers: cabecerasNoStore({
        "Content-Type": resultado.contentType,
        "Content-Disposition": `attachment; filename="${resultado.nombreArchivo}"`,
      }),
    });
  } catch {
    return errorPrivacidad(500, "internal", "Error interno");
  }
});
