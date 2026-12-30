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
  if (["orders", "inventory", "promos", "settings/company", "settings/payments", "settings/printing",
    "v1/products", "v1/categories", "v1/families", "v1/stock", "v1/orders", "v1/promotions"]
    .some((p) => es(ruta, `/api/${p}`))) return !pedidosEnabled();
  if (["bookings", "calendar", "v1/bookings", "v1/calendar", "settings/google", "settings/zoom"]
    .some((p) => es(ruta, `/api/${p}`))) return !agendaEnabled();
  if (es(ruta, "/api/settings/capi")) return !atribucionEnabled();
  if (["api-keys", "oauth-apps", "my-apps"].some((p) => es(ruta, `/api/settings/${p}`))) return !apiV1Enabled();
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

export function permiteRutaSesion(actor: Autorizacion, ruta: string, metodo: string): boolean {
  return reglaCumplida(clasificarRuta(SESION, ruta, metodo), (p) => permite(actor, p), tienePerfil(actor));
}

export function permiteRutaV1(actor: Autorizacion, ruta: string, metodo: string): boolean {
  return reglaCumplida(clasificarRuta(V1, ruta, metodo), (p) => permite(actor, p), tienePerfil(actor));
}
