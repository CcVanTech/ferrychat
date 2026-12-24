import { clasificarRuta, reglaCumplida, SESION, V1 } from "@/lib/permisos/superficies";
import { agendaEnabled } from "@/server/agenda/flag";
import { politicaModuloAgente } from "@/server/agent/estado";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { atribucionEnabled } from "@/server/attribution/flag";
import { isChannelEnabled } from "@/server/channels/enabled";
import { pedidosEnabled } from "@/server/orders/flag";
import { permite, tienePerfil, type Autorizacion } from "./politica";

const es = (ruta: string, prefijo: string) => ruta === prefijo || ruta.startsWith(`${prefijo}/`);

/** Las superficies opcionales conservan 404 incluso antes de comprobar el perfil. */
export function banderaAusente(ruta: string): boolean {
  if (["orders", "inventory", "promos", "settings/company", "settings/payments", "settings/printing"]
    .some((p) => es(ruta, `/api/${p}`))) return !pedidosEnabled();
  if (["bookings", "calendar", "v1/bookings", "v1/calendar", "settings/google", "settings/zoom"]
    .some((p) => es(ruta, `/api/${p}`))) return !agendaEnabled();
  if (es(ruta, "/api/settings/capi")) return !atribucionEnabled();
  if (["api-keys", "oauth-apps"].some((p) => es(ruta, `/api/settings/${p}`))) return !apiV1Enabled();
  const canales = ["instagram", "messenger", "tiktok"] as const;
  if (es(ruta, "/api/settings/channels")) return !canales.some(isChannelEnabled);
  const canal = canales.find((c) => es(ruta, `/api/settings/${c}`));
  return canal ? !isChannelEnabled(canal) : false;
}

export async function moduloAgenteAusente(ruta: string, organizationId: string): Promise<boolean> {
  const anterior = ["agent", "kb", "lab", "analytics/bot", "onboarding/status", "settings/ai", "settings/agent"];
  if (!anterior.some((p) => es(ruta, `/api/${p}`))) return false;
  const politica = await politicaModuloAgente(organizationId);
  return es(ruta, "/api/settings/agent") ? politica.estado === "deshabilitado" : !politica.activo;
}

/**
 * Ruta con cada segmento percent-decodificado, solo para clasificar: un id con
 * caracteres codificados (`mal%20id`) sigue siendo un segmento opaco que la ruta
 * valida (422), pero nunca se admite una barra u otro separador codificado que
 * cambie el número de segmentos.
 */
function rutaConSegmentosDecodificados(ruta: string): string | null {
  if (!ruta.includes("%")) return ruta;
  const segmentos: string[] = [];
  for (const segmento of ruta.split("/")) {
    let decodificado: string;
    try {
      decodificado = decodeURIComponent(segmento);
    } catch {
      return null;
    }
    if (/[\\/\u0000-\u001f\u007f%]/.test(decodificado)) return null;
    segmentos.push(decodificado);
  }
  return segmentos.join("/");
}

export function permiteRutaSesion(actor: Autorizacion, ruta: string, metodo: string): boolean {
  let regla = clasificarRuta(SESION, ruta, metodo);
  if (regla === undefined && ruta.includes("%")) {
    const decodificada = rutaConSegmentosDecodificados(ruta);
    if (decodificada) regla = clasificarRuta(SESION, decodificada, metodo);
  }
  return reglaCumplida(regla, (p) => permite(actor, p), tienePerfil(actor));
}

export function permiteRutaV1(actor: Autorizacion, ruta: string, metodo: string): boolean {
  return reglaCumplida(clasificarRuta(V1, ruta, metodo), (p) => permite(actor, p), tienePerfil(actor));
}
