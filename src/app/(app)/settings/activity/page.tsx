import { notFound } from "next/navigation";
import { LineaActividad } from "@/components/actividad/linea-actividad";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function PaginaDeActividad() {
  const sesion = await sesionParaPagina("/settings/activity");
  // Vale con la política aplicada o sin ella: solo el Propietario.
  if (sesion.role !== "owner") notFound();
  return <LineaActividad />;
}
