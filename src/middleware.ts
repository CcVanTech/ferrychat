import { NextResponse } from "next/server";
import { HSTS, usaHttps } from "@/lib/cabeceras";

/**
 * HSTS depende de `APP_BASE_URL`, que solo se conoce al ejecutar:
 * `next.config.ts` se congela en el build.
 *
 * Fuera de `/api`: el middleware retiene el cuerpo de la petición y recortaría
 * las subidas grandes. HSTS vale para todo el dominio desde la primera página.
 */
export function middleware() {
  const respuesta = NextResponse.next();
  if (usaHttps(process.env.APP_BASE_URL)) {
    respuesta.headers.set("Strict-Transport-Security", HSTS);
  }
  return respuesta;
}

export const config = { matcher: ["/((?!api/|_next/).*)"] };
