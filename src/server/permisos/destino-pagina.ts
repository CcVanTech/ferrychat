import type { Permiso } from "@/lib/permisos/catalogo";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { pedidosEnabled } from "@/server/orders/flag";

function esRutaDeBandeja(ruta: string): boolean {
  return ruta === "/inbox" || ruta.startsWith("/inbox/");
}

/**
 * #14 — Bodega no tiene permiso de Bandeja. Cuando entra directo a `/inbox`
 * no lo dejamos con el 404 en inglés de Next: lo llevamos a un destino que
 * sí puede ver, sin ampliar permisos ni tocar las banderas apagadas.
 */
export function destinoSinBandejaParaBodega(
  ruta: string,
  efectivos: { perfil: string; permitidos: readonly Permiso[] } | null | undefined
): string | null {
  if (!esRutaDeBandeja(ruta) || !efectivos || efectivos.perfil !== "bodega") return null;
  if (pedidosEnabled()) {
    if (paginaPermitida("/orders", efectivos.permitidos)) return "/orders";
    if (paginaPermitida("/inventory", efectivos.permitidos)) return "/inventory";
  }
  return "/settings/appearance";
}
