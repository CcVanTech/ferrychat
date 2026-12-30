import { notFound } from "next/navigation";
import { Promociones } from "@/components/pipeline/promociones";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { canConfigure } from "@/lib/auth/roles";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

/**
 * 140 — Promociones: sección propia de Gestión comercial, detrás de PEDIDOS.
 * La página exige `promociones.aplicar`; administrar exige
 * `promociones.gestionar` y el análisis de costos, `inventario.costos`.
 */
export default async function PromotionsPage() {
  if (!pedidosEnabled()) notFound();
  const session = await sesionParaPagina("/promotions");
  const branding = await getBranding(session.organizationId);
  const puedeAdministrar = permite(session, "promociones.gestionar", canConfigure(session.role));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:py-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Promociones</h1>
          <p className="mt-0.5 text-[13px] text-text-3">
            Códigos que el cliente escribe y promociones automáticas que se aplican solas, sobre el subtotal antes de IVA.
          </p>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <Promociones
          currency={branding?.currency ?? DEFAULT_CURRENCY}
          puedeAdministrar={puedeAdministrar}
          puedeAnalizarCostos={puedeAdministrar && permite(session, "inventario.costos", canConfigure(session.role))}
        />
      </div>
    </div>
  );
}
