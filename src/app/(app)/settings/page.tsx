import { redirect } from "next/navigation";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";

export default async function SettingsPage() {
  const sesion = await sesionParaPagina("/settings");
  redirect(permite(sesion, "integraciones.configurar") ? "/settings/whatsapp" : "/settings/appearance");
}
