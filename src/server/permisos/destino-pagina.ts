import type { Permiso } from "@/lib/permisos/catalogo";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { pedidosEnabled } from "@/server/orders/flag";
import type { Efectivos } from "./efectivos";
import { tienePerfil } from "./politica";

type EfectivosDePagina = {
  perfil: string;
  rolBase: string | null;
  permitidos: readonly Permiso[];
};

function esRutaDeBandeja(ruta: string): boolean {
  return ruta === "/inbox" || ruta.startsWith("/inbox/");
}

/**
 * #14 — Cualquier perfil efectivo con acceso al CRM pero sin permiso de
 * Bandeja entra directo a `/inbox` y no debe quedarse con el 404 en inglés de
 * Next. Se decide por permisos efectivos (no por la clave del perfil), solo si
 * la Bandeja está denegada, y se reutilizan los destinos seguros existentes:
 * Envíos si `PEDIDOS` está encendido y hay permiso, luego Inventario y, como
 * último recurso, Apariencia (permitida a todo el equipo). Nunca redirige a
 * otra ruta denegada ni amplía permisos.
 */
export function destinoSeguroSinBandeja(
  ruta: string,
  efectivos: EfectivosDePagina | null | undefined
): string | null {
  if (!esRutaDeBandeja(ruta) || !efectivos) return null;
  if (!tienePerfil({ efectivos: efectivos as unknown as Efectivos })) return null;
  if (paginaPermitida("/inbox", efectivos.permitidos)) return null;
  if (pedidosEnabled()) {
    if (paginaPermitida("/orders", efectivos.permitidos)) return "/orders";
    if (paginaPermitida("/inventory", efectivos.permitidos)) return "/inventory";
  }
  return paginaPermitida("/settings/appearance", efectivos.permitidos) ? "/settings/appearance" : null;
}
