import { notFound, redirect } from "next/navigation";
import { getSessionOrNull, type SessionContext } from "@/lib/auth/session";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { tienePerfil } from "./politica";

export async function sesionParaPagina(ruta: string): Promise<SessionContext> {
  const sesion = await getSessionOrNull();
  if (!sesion) redirect("/login");
  if (!tienePerfil(sesion)) redirect("/sin-acceso");
  if (!paginaPermitida(ruta, sesion.efectivos?.permitidos)) notFound();
  return sesion;
}
