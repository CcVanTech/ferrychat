import { cookies } from "next/headers";
import { AparienciaClient } from "@/components/settings/apariencia-client";
import { EsperandoCard } from "@/components/settings/esperando-card";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { canConfigure } from "@/lib/auth/roles";
import { avisoEsperandoDeCookie, ESPERANDO_COOKIE } from "@/lib/esperando";
import {
  NAV_ESCRITORIO_COOKIE,
  normalizarNavegacionEscritorio,
} from "@/lib/nav-escritorio";
import { aparienciaActual } from "@/server/apariencia";

export const dynamic = "force-dynamic";

/**
 * 062 — Ajustes → Apariencia: la ve todo el equipo; el predeterminado, quien
 * configura. 077 — Debajo, lo que cada persona ve cuando un cliente espera.
 */
export default async function AparienciaPage() {
  const session = await sesionParaPagina("/settings/appearance");
  const { apariencia, propia, delNegocio } = await aparienciaActual(session.organizationId);
  const jar = await cookies();
  const esperando = avisoEsperandoDeCookie(jar.get(ESPERANDO_COOKIE)?.value);
  const navEscritorio = normalizarNavegacionEscritorio(
    jar.get(NAV_ESCRITORIO_COOKIE)?.value
  );
  return (
    <div className="space-y-6">
      <AparienciaClient
        inicial={apariencia}
        propia={propia}
        delNegocio={delNegocio}
        puedeConfigurar={permite(session, "negocio.configurar", canConfigure(session.role))}
        navEscritorioInicial={navEscritorio}
      />
      <div className="max-w-3xl">
        <EsperandoCard inicial={esperando} />
      </div>
    </div>
  );
}
