import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cambioDeContrasenaPendiente } from "@/lib/auth/session";

/** 129 — A dónde va una página sin sesión utilizable. */
export async function redirigirSinSesion(): Promise<never> {
  let pendiente = false;
  try {
    pendiente = await cambioDeContrasenaPendiente(await headers());
  } catch {
    // Sin poder leer la petición, al login.
  }
  redirect(pendiente ? "/cambiar-contrasena" : "/login");
}
