import type { SessionContext } from "@/lib/auth/session";
import { puedeSolicitarBorrado } from "./evaluar-borrado";

/**
 * 118 — Guardia única para exportación y vista previa/borrado de datos
 * personales. La identidad sale SOLO de la sesión (nunca de body, query ni
 * cabeceras de la petición). Sin política aplicada manda el rol base
 * owner/admin; con política aplicada, Propietario o perfil comercial
 * predefinido Administrador (`admin`). Nunca conceden perfiles personalizados,
 * excepciones individuales ni un nombre escrito; una membresía ambigua,
 * ilegible o ausente falla cerrada. Las credenciales de API/MCP no entran.
 */
export function puedeUsarPrivacidad(
  session: Pick<SessionContext, "role" | "efectivos">
): boolean {
  const efectos = session.efectivos ?? null;
  if (!efectos) {
    return puedeSolicitarBorrado({ rolBase: session.role, politicaAplicada: false });
  }
  if (efectos.credencial) return false;
  if (
    efectos.perfil === "personalizado" ||
    efectos.perfil === "sin_asignar" ||
    efectos.perfil === "desconocido" ||
    efectos.perfil === "sin_membresia"
  ) {
    return false;
  }
  return puedeSolicitarBorrado({
    rolBase: efectos.rolBase,
    perfilEfectivo: efectos.perfil === "propietario" ? "owner" : efectos.perfil,
    politicaAplicada: true,
  });
}

/** Cabeceras de privacidad: nunca cachear respuestas con datos personales. */
export function cabecerasNoStore(extra: Record<string, string> = {}): HeadersInit {
  return {
    "Cache-Control": "no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  };
}

export function jsonPrivacidad(
  body: unknown,
  status = 200,
  extra: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: cabecerasNoStore({ "Content-Type": "application/json; charset=utf-8", ...extra }),
  });
}

export function errorPrivacidad(
  status: number,
  code: string,
  message: string
): Response {
  return jsonPrivacidad({ error: { code, message } }, status);
}
