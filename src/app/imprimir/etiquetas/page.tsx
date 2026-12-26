import { notFound } from "next/navigation";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { pedidosEnabled } from "@/server/orders/flag";
import { origenDeVuelta, pedidoDeVuelta, pestanaDeVuelta } from "@/lib/envios";
import { VistaEtiquetas } from "@/components/orders/vista-etiquetas";
import "./etiquetas.css";

export const dynamic = "force-dynamic";

/**
 * 092 — Vista previa e impresión de etiquetas de envío. Vive fuera del shell
 * de la app (sin menú, chat ni controles del CRM): lo único que no es papel es
 * la barra de arriba, y esa se oculta al imprimir.
 */
export default async function PaginaDeEtiquetas({ searchParams }: { searchParams: Promise<{ ids?: string | string[]; volver?: string | string[]; pedido?: string | string[]; tab?: string | string[] }> }) {
  if (!pedidosEnabled()) notFound();
  const sesion = await sesionParaPagina("/imprimir/etiquetas");
  const { ids, volver, pedido, tab } = await searchParams;
  const texto = Array.isArray(ids) ? ids.join(",") : (ids ?? "");
  const primero = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  // `volver`, `pedido` y `tab` solo admiten valores conocidos; cualquier otro cae a Pedidos.
  const origen = permite(sesion, "pedidos.ver") ? origenDeVuelta(primero(volver)) : "envios";
  return (
    <VistaEtiquetas
      ids={texto.split(",").map((s) => s.trim()).filter(Boolean)}
      volver={origen}
      pedido={origen === "pedido" ? pedidoDeVuelta(primero(pedido)) : null}
      pestana={origen === "pedido" ? pestanaDeVuelta(primero(tab)) : null}
    />
  );
}
