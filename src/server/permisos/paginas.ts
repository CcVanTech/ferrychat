import { notFound, redirect } from "next/navigation";
import { getSessionOrNull, type SessionContext } from "@/lib/auth/session";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { destinoSeguroSinBandeja } from "./destino-pagina";
import { redirigirSinSesion } from "@/server/auth/sin-sesion";
import { tienePerfil } from "./politica";

export async function sesionParaPagina(ruta: string): Promise<SessionContext> {
  const sesion = await getSessionOrNull();
  if (!sesion) return redirigirSinSesion();
  if (!tienePerfil(sesion)) redirect("/sin-acceso");
  if (!paginaPermitida(ruta, sesion.efectivos?.permitidos)) {
    const destino = destinoSeguroSinBandeja(ruta, sesion.efectivos);
    if (destino) redirect(destino);
    notFound();
  }
  return sesion;
}
