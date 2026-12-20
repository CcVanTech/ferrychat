import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { pedidosEnabled } from "@/server/orders/flag";
import { VistaEtiquetas } from "@/components/orders/vista-etiquetas";
import "./etiquetas.css";

export const dynamic = "force-dynamic";

/**
 * 092 — Vista previa e impresión de etiquetas de envío. Vive fuera del shell
 * de la app (sin menú, chat ni controles del CRM): lo único que no es papel es
 * la barra de arriba, y esa se oculta al imprimir.
 */
export default async function PaginaDeEtiquetas({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  if (!pedidosEnabled()) notFound();
  if (!(await getSessionOrNull())) redirect("/login");
  const { ids } = await searchParams;
  const texto = Array.isArray(ids) ? ids.join(",") : (ids ?? "");
  return <VistaEtiquetas ids={texto.split(",").map((s) => s.trim()).filter(Boolean)} />;
}
