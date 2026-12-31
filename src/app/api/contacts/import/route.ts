import { constancia } from "@/server/actividad/constancia";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { IMPORT_MAX_ROWS, prepareImport } from "@/lib/contact-import";
import { importContacts } from "@/server/contacts-import";
import { veCedula } from "@/server/contactos-acceso";
import { permite } from "@/server/permisos/politica";
import { bloqueoModuloAgente } from "@/server/agent/http";

export const dynamic = "force-dynamic";

const importSchema = z.object({
  contacts: z
    .array(
      z.object({
        name: z.string().max(200),
        phone: z.string().max(40),
        id: z.string().max(100).optional(),
        cedula: z.string().max(40).optional(),
        email: z.string().max(300).optional(),
        city: z.string().max(200).optional(),
        line: z.number().int().min(0).optional(),
      })
    )
    .min(1)
    .max(IMPORT_MAX_ROWS),
  /** El agente no les responde: los atiende el dueño. */
  aiPaused: z.boolean().optional(),
  /** 133 — Completar y actualizar a quienes ya existen; exige editar contactos. */
  actualizar: z.boolean().optional(),
});

/**
 * Importación de contactos en lote (CSV leído en el navegador).
 *
 * El navegador ya validó para enseñar la vista previa, pero aquí se valida
 * otra vez con la MISMA función: lo que llega por la red no es de fiar, y un
 * teléfono sin código de país crearía un contacto que nunca casa con quien
 * escriba después.
 */
export const POST = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, importSchema);
  if (!body.ok) return body.response;

  // 2.2 — «El agente no les responde» es una acción de IA: sin módulo
  // activado no existe. Importar contactos sin esa marca sigue funcionando.
  if (body.data.aiPaused === true) {
    const bloqueo = await bloqueoModuloAgente(session.organizationId);
    if (bloqueo) return bloqueo;
  }

  const edita = veCedula(session);
  if (body.data.actualizar && !permite(session, "contactos.editar")) {
    return apiError(403, "forbidden", "No tienes permiso para actualizar contactos existentes");
  }
  // 133 — Sin editar contactos, la columna de cédula no existe: ni se valida.
  const { valid, problems, avisos } = prepareImport(
    edita ? body.data.contacts : body.data.contacts.map(({ cedula: _, ...r }) => r)
  );
  if (valid.length === 0) {
    return apiError(
      422,
      "nothing_to_import",
      "Ningún renglón trae un teléfono válido con código de país"
    );
  }

  const { omitidos, cedulasRepetidas, ...result } = await importContacts(session.organizationId, valid, {
    aiPaused: body.data.aiPaused ?? false,
    actualizar: body.data.actualizar ?? false,
  }, (r) => constancia(session, "datos.importados", { despues: { tipoDatos: "contactos", cantidad: r.created + r.updated } }));
  return Response.json({
    ...result,
    ...(edita ? { cedulasRepetidas } : {}),
    skipped: [...problems, ...omitidos],
    avisos,
  });
});
