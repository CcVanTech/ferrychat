import { notFound } from "next/navigation";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { canConfigure } from "@/lib/auth/roles";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";
import { InventoryClient } from "@/components/inventory/inventory-client";
import { StockSinPrecios } from "@/components/inventory/stock-sin-precios";
import { puedeAutorizarBajoCosto, veCostos, vePrecios } from "@/server/permisos/datos";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  if (!pedidosEnabled()) notFound();
  const session = await sesionParaPagina("/inventory");
  const puedeAjustar = permite(session, "inventario.existencias");
  if (!vePrecios(session)) return <StockSinPrecios puedeAjustar={puedeAjustar} />;
  const { currency } = await getBranding(session.organizationId);
  return <InventoryClient currency={currency}
    puedeAdministrar={permite(session, "inventario.catalogo", canConfigure(session.role))}
    puedeEditar={permite(session, "inventario.catalogo") && permite(session, "inventario.precios")}
    puedeAjustar={puedeAjustar}
    veImpuestos={permite(session, "inventario.precios")}
    puedeImpuestos={permite(session, "inventario.precios", canConfigure(session.role))}
    puedeEditarCosto={veCostos(session, session.role)}
    puedeAutorizarPrecio={puedeAutorizarBajoCosto(session, session.role)}
    puedeExportar={permite(session, "datos.exportar")} />;
}
