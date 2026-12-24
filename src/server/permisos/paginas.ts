import { notFound, redirect } from "next/navigation";
import { getSessionOrNull, type SessionContext } from "@/lib/auth/session";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { destinoSinBandejaParaBodega } from "./destino-pagina";
import { tienePerfil } from "./politica";

export async function sesionParaPagina(ruta: string): Promise<SessionContext> {
  const sesion = await getSessionOrNull();
  if (!sesion) redirect("/login");
  if (!tienePerfil(sesion)) redirect("/sin-acceso");
  if (!paginaPermitida(ruta, sesion.efectivos?.permitidos)) {
    const destino = destinoSinBandejaParaBodega(ruta, sesion.efectivos);
    if (destino) redirect(destino);
    notFound();
  }
  return sesion;
}
