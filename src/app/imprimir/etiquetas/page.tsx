import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";
import { origenDeVuelta } from "@/lib/envios";
import { VistaEtiquetas } from "@/components/orders/vista-etiquetas";
import "./etiquetas.css";

export const dynamic = "force-dynamic";

/**
 * 092 — Vista previa e impresión de etiquetas de envío. Vive fuera del shell
 * de la app (sin menú, chat ni controles del CRM): lo único que no es papel es
 * la barra de arriba, y esa se oculta al imprimir.
 */
export default async function PaginaDeEtiquetas({ searchParams }: { searchParams: Promise<{ ids?: string | string[]; volver?: string | string[] }> }) {
  if (!pedidosEnabled()) notFound();
  if (!(await getSessionOrNull())) redirect("/login");
  const { ids, volver } = await searchParams;
  const texto = Array.isArray(ids) ? ids.join(",") : (ids ?? "");
  // `volver` solo admite orígenes conocidos; cualquier otro valor cae a Pedidos.
  const origen = origenDeVuelta(Array.isArray(volver) ? volver[0] : volver);
  return <VistaEtiquetas ids={texto.split(",").map((s) => s.trim()).filter(Boolean)} volver={origen} />;
}
