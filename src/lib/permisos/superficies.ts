import type { Permiso } from "./catalogo";

type Regla = Permiso | readonly Permiso[] | "perfil" | "campos" | "gestion";
type Metodos = Readonly<Partial<Record<string, Regla>>>;

const hilos = "conversaciones.ver";
const responder = "conversaciones.responder";
const ventas = "ventas.operar";
const negocio = "negocio.configurar";
const integra = "integraciones.configurar";
const agente = "agente.configurar";
const canal = "canales.configurar";
const marca = "marca.configurar";
const catalogo = "inventario.catalogo";
const existencias = "inventario.existencias";
const pedidos = "pedidos.ver";
const operar = [pedidos, "pedidos.operar"] as const;

export const SESION: Readonly<Record<string, Metodos>> = {
  "conversations": { GET: hilos },
  "conversations/search-messages": { GET: hilos },
  "conversations/resumen": { GET: hilos },
  "conversations/:id": { PATCH: [hilos, responder], DELETE: "conversaciones.eliminar" },
  "conversations/:id/eventos": { GET: hilos },
  "conversations/:id/messages": { GET: hilos, POST: responder },
  "conversations/:id/messages/:messageId/reaction": { POST: responder },
  "conversations/:id/messages/forward": { POST: [hilos, responder] },
  "conversations/:id/messages/forward-image": { POST: [hilos, responder] },
  "conversations/:id/messages/media": { POST: responder },
  "conversations/:id/messages/template": { POST: responder },
  "conversations/:id/notes": { GET: hilos, POST: responder },
  "conversations/:id/notes/:noteId": { DELETE: "campos" },
  "conversations/:id/pin": { POST: hilos, DELETE: hilos },
  "media/:assetId": { GET: "campos" },
  "contacts": { GET: "contactos.ver", POST: "contactos.editar" },
  "contacts/:id": { GET: "contactos.ver", PATCH: "contactos.editar" },
  "contacts/:id/consentimiento": { GET: "contactos.ver", POST: "contactos.editar" },
  "contacts/:id/addresses": { GET: "contactos.ver", POST: "contactos.editar" },
  "contacts/:id/addresses/:addressId": { PATCH: "contactos.editar", DELETE: "contactos.editar" },
  "contacts/:id/start-conversation": { POST: responder },
  // 118 — Privacidad: la guardia de servidor (`puedeUsarPrivacidad`) decide en
  // ambos modos; "gestion" solo deja pasar a sesión autenticada hacia ella.
  "contacts/:id/privacidad": { GET: "gestion" },
  "contacts/:id/privacidad/export": { POST: "gestion" },
  "contacts/import": { POST: "contactos.importar" },
  "contacts/export.csv": { POST: "contactos.exportar" },
  "contacts/search": { POST: "contactos.ver" },
  "pipeline/board": { GET: ventas },
  "pipeline/leads": { POST: ventas },
  "pipeline/leads/:id": { PATCH: ventas },
  "pipeline/stages": { GET: ventas, POST: negocio },
  "pipeline/stages/:id": { PATCH: negocio, DELETE: negocio },
  "bookings": { GET: ventas, POST: ventas },
  "bookings/:id": { PATCH: ventas },
  // Quien agenda necesita ver los huecos; configurarlos sigue siendo del negocio.
  "calendar/availability": { GET: ventas },
  "calendar/settings": { GET: negocio, PUT: negocio },
  "orders": { GET: pedidos, POST: operar },
  "orders/:id": { GET: pedidos, PATCH: operar },
  "orders/:id/chat": { GET: [pedidos, hilos] },
  "orders/:id/collection-responsible": { PATCH: [pedidos, "abonos.registrar"] },
  // Además el servicio solo devuelve los pedidos de los que se es responsable.
  "orders/collection-alerts": { GET: [pedidos, "abonos.registrar"] },
  "orders/:id/confirm": { POST: operar },
  "orders/:id/status": { PATCH: operar },
  "orders/:id/payment-follow-up": { PATCH: operar },
  "orders/pending-balances": { GET: pedidos },
  "orders/:id/promo": { PUT: [pedidos, "promociones.aplicar"] },
  "orders/:id/payments": { POST: [pedidos, "abonos.registrar"] },
  "orders/:id/payments/:paymentId/void": { POST: [pedidos, "abonos.anular"] },
  // Devoluciones aún no tiene permiso propio: exige el de corregir dinero, y la
  // ruta mantiene además su restricción de rol.
  "orders/:id/refunds": { POST: [pedidos, "abonos.anular"] },
  "orders/:id/refunds/:refundId/void": { POST: [pedidos, "abonos.anular"] },
  "orders/shipments": { GET: "envios.operar", PATCH: "envios.operar" },
  "orders/labels": { GET: "envios.operar" },
  "promos": { GET: "promociones.aplicar", POST: "promociones.gestionar" },
  "promos/analisis": { POST: ["promociones.gestionar", "inventario.costos"] },
  "promos/:id": { PATCH: "promociones.gestionar", DELETE: "promociones.gestionar" },
  "inventory": { GET: "inventario.ver", POST: [catalogo, "inventario.precios"] },
  "inventory/:id": { PATCH: "campos", DELETE: catalogo },
  "inventory/:id/image": { PUT: catalogo, DELETE: catalogo },
  "inventory/:id/price-authorization": { POST: "pedidos.autorizar_bajo_costo" },
  "inventory/:id/adjust": { POST: existencias },
  "inventory/:id/restock": { POST: existencias },
  "inventory/:id/impuestos": { GET: "inventario.precios", PUT: "inventario.precios" },
  "inventory/categories": { GET: "inventario.ver", POST: catalogo },
  "inventory/categories/:categoryId": { PATCH: catalogo, DELETE: catalogo },
  "inventory/categories/order": { PUT: catalogo },
  "inventory/families": { GET: "inventario.ver", POST: catalogo },
  "inventory/families/:id": { PATCH: catalogo, DELETE: catalogo },
  "inventory/import/apply": { POST: [catalogo, "inventario.precios", existencias] },
  "inventory/import/preview": { POST: [catalogo, "inventario.precios", existencias] },
  "inventory/movements": { GET: existencias },
  "inventory/export.csv": { GET: ["datos.exportar", "inventario.ver"] },
  "inventory/movements/export.csv": { GET: ["datos.exportar", "inventario.ver"] },
  "inventory/imports/:id/backup.csv": { GET: ["datos.exportar", "inventario.ver"] },
  "analytics/sales": { GET: "resultados.ver" },
  "analytics/bot": { GET: "resultados.ver" },
  "analytics/ads": { GET: "resultados.ver" },
  "analytics/hygiene": { GET: "resultados.ver" },
  "agent/brain-status": { GET: agente },
  "agent/profile": { GET: agente, PUT: agente },
  "agent/profile/preset": { POST: agente },
  "kb": { GET: agente, POST: agente },
  "kb/size": { GET: agente },
  "kb/:id": { PATCH: agente, DELETE: agente },
  "lab/runs": { GET: agente, POST: agente },
  "lab/runs/:id": { GET: agente },
  "lab/suggestions/apply": { POST: agente },
  "onboarding/status": { GET: negocio },
  "quick-replies": { GET: hilos, POST: "respuestas.gestionar" },
  "quick-replies/:id": { PATCH: "respuestas.gestionar", DELETE: "respuestas.gestionar" },
  "seed/demo": { POST: negocio },
  "templates": { GET: responder, POST: negocio },
  "templates/sync": { POST: negocio },
  "settings/activity": { GET: "gestion" },
  "settings/agent": { GET: "equipo.perfiles" },
  "settings/agent/activar": { POST: "equipo.perfiles" },
  "settings/ai": { GET: integra, PUT: integra, DELETE: integra },
  "settings/ai/models": { POST: integra },
  "settings/ai/test": { POST: integra },
  "settings/api-keys": { GET: integra, POST: integra },
  "settings/api-keys/:id": { DELETE: integra },
  "settings/oauth-apps": { GET: integra },
  "settings/oauth-apps/:id": { DELETE: integra },
  "settings/appearance": { GET: "perfil", PUT: negocio },
  "settings/branding": { PUT: marca },
  "settings/branding/favicon": { PUT: marca, DELETE: marca },
  "settings/channels": { GET: canal, POST: canal },
  "settings/instagram": { GET: canal, PUT: canal },
  "settings/messenger": { GET: canal, PUT: canal },
  "settings/tiktok": { GET: canal, PUT: canal },
  "settings/company": { GET: negocio, PUT: negocio },
  "settings/timezone": { GET: negocio, PUT: negocio },
  "settings/payments": { GET: negocio, PUT: negocio },
  "settings/payments/collection-mode": { GET: negocio, PUT: negocio },
  "settings/printing": { GET: negocio, PUT: negocio },
  "settings/capi": { GET: integra, PUT: integra, DELETE: integra },
  "settings/capi/events": { GET: integra },
  "settings/google": { GET: integra, PUT: integra, DELETE: integra },
  "settings/google/test": { POST: integra },
  "settings/zoom": { GET: integra, PUT: integra, DELETE: integra },
  "settings/zoom/test": { POST: integra },
  "settings/whatsapp": { GET: integra, PUT: integra, DELETE: integra },
  "settings/whatsapp/embedded": { GET: integra, POST: integra },
  "settings/whatsapp/test": { POST: integra },
  "settings/webhook": { GET: integra, POST: integra },
  "settings/webhook/eventos": { GET: integra, POST: integra },
  "settings/team": { GET: "equipo.ver", POST: "equipo.alta" },
  // Las guardas de gestión ya aplican en ambos modos, con auditoría transaccional.
  // 129 — Quitar y restablecer: el servicio exige Propietario.
  "settings/team/:id": { GET: "gestion", DELETE: "gestion" },
  "settings/team/:id/contrasena": { POST: "gestion" },
  "settings/team/permisos": { GET: "gestion" },
  "settings/team/permisos/miembros/:id": { PUT: "gestion" },
  "settings/team/permisos/miembros/:id/efectivos": { GET: "gestion" },
  "settings/team/permisos/miembros/:id/excepciones": { PUT: "gestion", POST: "gestion" },
  "settings/team/permisos/perfiles": { POST: "gestion" },
  "settings/team/permisos/perfiles/:id": { PATCH: "gestion", DELETE: "gestion" },
  "settings/team/permisos/revision": { POST: "gestion" },
};

export const V1: Readonly<Record<string, Metodos>> = {
  "v1/me": { GET: "perfil" },
  "v1/conversations": { GET: hilos },
  "v1/conversations/:id/messages": { GET: hilos, POST: responder },
  "v1/conversations/:id/notes": { GET: hilos, POST: responder },
  "v1/contacts": { GET: "contactos.ver", POST: "contactos.editar" },
  "v1/contacts/:id": { GET: "contactos.ver", PATCH: "contactos.editar" },
  "v1/leads/:id": { PATCH: ventas },
  "v1/bookings": { GET: ventas, POST: ventas },
  "v1/pipeline/stages": { GET: ventas, POST: negocio },
  "v1/pipeline/stages/:id": { PATCH: negocio, DELETE: negocio },
  "v1/quick-replies": { GET: "respuestas.gestionar", POST: "respuestas.gestionar" },
  "v1/quick-replies/:id": { PATCH: "respuestas.gestionar", DELETE: "respuestas.gestionar" },
  "v1/agent/preset": { POST: agente },
  "v1/agent/profile": { GET: agente, PUT: agente },
  "v1/agent/readiness": { GET: agente },
  "v1/agent/simulate": { POST: agente },
  "v1/brain": { GET: agente },
  "v1/ai": { GET: integra, PUT: integra },
  "v1/knowledge": { GET: agente, POST: agente },
  "v1/knowledge/size": { GET: agente },
  "v1/knowledge/:id": { PATCH: agente, DELETE: agente },
  "v1/calendar/settings": { GET: negocio, PUT: negocio },
  "v1/calendar/availability": { GET: negocio },
  "v1/products": { GET: "inventario.ver" },
  "v1/categories": { GET: "inventario.ver" },
  "v1/families": { GET: "inventario.ver" },
  "v1/stock": { GET: "inventario.ver" },
  "v1/stock/movements": { GET: "inventario.existencias" },
  "v1/orders": { GET: pedidos },
  "v1/orders/:id": { GET: pedidos },
  "v1/promotions": { GET: "promociones.aplicar" },
  "v1/mcp": { POST: "perfil" },
};

export function clasificarRuta(tabla: typeof SESION, pathname: string, metodo: string): Regla | undefined {
  // Las rutas protegidas solo tienen segmentos fijos o IDs opacos.
  // No se resuelven alias codificados que puedan caer en una regla dinámica.
  if (!pathname.startsWith("/api/") || pathname.includes("%")) return;
  const ruta = pathname.slice(5).replace(/\/$/, "");
  const partes = ruta.split("/");
  if (!Object.hasOwn(tabla, ruta) && Object.hasOwn(tabla, ruta.toLowerCase())) return;
  const exacta = Object.hasOwn(tabla, ruta) ? tabla[ruta] : undefined;
  const dinamica = exacta ?? Object.entries(tabla).find(([plantilla]) => {
    const segmentos = plantilla.split("/");
    return segmentos.length === partes.length && segmentos.every(
      (p, i) => p.startsWith(":") ? !!partes[i] : p === partes[i],
    );
  })?.[1];
  return dinamica?.[metodo === "HEAD" ? "GET" : metodo];
}

export function reglaCumplida(
  regla: Regla | undefined,
  tiene: (permiso: Permiso) => boolean,
  perfil: boolean,
): boolean {
  if (regla === undefined) return false;
  if (regla === "gestion") return true;
  if (regla === "perfil" || regla === "campos") return perfil;
  return typeof regla === "string" ? tiene(regla) : regla.every(tiene);
}

/** Navegación y páginas comparten estas reglas; `/orders` admite una vista solo de envíos. */
const PAGINAS: Readonly<Record<string, Permiso | readonly Permiso[]>> = {
  "/inbox": hilos, "/contacts": "contactos.ver", "/pipeline": ventas, "/bookings": ventas,
  "/inventory": "inventario.ver", "/promotions": "promociones.aplicar",
  "/results": "resultados.ver", "/agent": agente, "/lab": agente,
  "/onboarding": negocio, "/settings/agent": "equipo.perfiles", "/settings/activity": "auditoria.ver",
  "/settings/ai": integra, "/settings/api": integra, "/settings/api/docs": integra,
  "/settings/whatsapp": integra, "/settings/ads": integra, "/settings/calendar": negocio,
  "/settings/company": negocio, "/settings/timezone": negocio, "/settings/payments": negocio, "/settings/printing": negocio,
  "/settings/branding": marca, "/settings/channels": canal, "/settings/instagram": canal,
  "/settings/messenger": canal, "/settings/tiktok": canal, "/settings/team": "equipo.ver",
  "/settings/quick-replies": [hilos, "respuestas.gestionar"],
  "/settings/templates": [responder, negocio],
  "/imprimir/etiquetas": "envios.operar",
};

export function paginaPermitida(ruta: string, permisos?: readonly Permiso[]): boolean {
  if (!permisos) return true;
  if (ruta === "/orders") return permisos.includes(pedidos) || permisos.includes("envios.operar");
  // Apariencia y Contraseña son de cada persona.
  if (ruta === "/settings" || ruta === "/settings/appearance" || ruta === "/settings/password") return true;
  return reglaCumplida(PAGINAS[ruta], (p) => permisos.includes(p), true);
}
