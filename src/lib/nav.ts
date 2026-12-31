import {
  BadgePercent,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  FlaskConical,
  Inbox,
  Kanban,
  ListChecks,
  Megaphone,
  Settings,
  Sparkles,
  Users,
  Package,
  type LucideIcon,
} from "lucide-react";
import { canConfigure } from "@/lib/auth/roles";
import { paginaPermitida } from "@/lib/permisos/superficies";
import type { Permiso } from "@/lib/permisos/catalogo";

/**
 * #87 — El modelo del menú, separado del componente que lo pinta.
 *
 * Qué entradas existen lo deciden dos cosas que el nav de cliente no puede
 * leer solo: las banderas de la instancia (`AGENDA`, `CHANNELS`, `ATRIBUCION`,
 * que bajan por prop desde el servidor) y el rol de quien mira. Tenerlo aquí,
 * sin React, deja que una prueba unitaria afirme qué aparece y qué no sin
 * dibujar nada.
 */

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Selecciona el contador del ítem. `true` es el contador de la Bandeja. */
  badge?: true | "saldos";
};

export type NavGroup = {
  /** Encabezado pequeño; sin él, el grupo es una entrada suelta. */
  title?: string;
  items: NavItem[];
};

/** La única entrada que va abajo, separada del resto. */
export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  label: "Ajustes",
  icon: Settings,
};

/**
 * Grupos de la barra lateral, en el orden en que se leen: lo que se opera
 * cada día, lo comercial, la inteligencia artificial (solo con el módulo de
 * agente de IA activado, 2.2) y la administración, con Ajustes al final.
 */
export function appNavGroups({
  agenda = false,
  pedidos = false,
  campanas = false,
  agente = false,
  simulacion,
  ia,
  role,
  permisos,
}: {
  /** 015 — "Citas" solo existe si esta instancia encendió la agenda. */
  agenda?: boolean;
  pedidos?: boolean;
  /** Campañas simuladas: mocks fuera de producción y quien mira puede verlas (`puedeVerCampanas`). */
  campanas?: boolean;
  /**
   * 2.2 — El módulo de agente de IA está ACTIVADO para esta organización
   * (política de servidor; no confundir con `agent_profile.enabled`, que solo
   * decide si hay respuestas automáticas). Con el módulo activado los
   * controles de gestión siguen visibles aunque las respuestas estén en pausa.
   */
  agente?: boolean;
  /** Sinónimos admitidos por el modelo puro; la UI pasa `campanas` y `agente`. */
  simulacion?: boolean;
  ia?: boolean;
  /** #86 — La guía de inicio solo para quien puede configurar (y con IA activa). */
  role?: string | null;
  permisos?: readonly Permiso[];
}): NavGroup[] {
  const conSimulacion = campanas || simulacion === true;
  const conIa = agente || ia === true;

  const operacion: NavItem[] = [
    { href: "/inbox", label: "Bandeja", icon: Inbox, badge: true },
    { href: "/contacts", label: "Contactos", icon: Users },
    { href: "/pipeline", label: "Pipeline", icon: Kanban },
  ];
  // Citas va después de Pipeline: es el paso siguiente de un trato, no una
  // sección aparte.
  if (agenda) operacion.push({ href: "/bookings", label: "Citas", icon: CalendarDays });

  const comercial: NavItem[] = [];
  if (pedidos) {
    comercial.push({ href: "/inventory", label: "Inventario", icon: Package });
    comercial.push({ href: "/orders", label: "Pedidos", icon: ClipboardList, badge: "saldos" });
    // 140 — Promociones es sección propia de Gestión comercial, no pestaña de Pipeline.
    comercial.push({ href: "/promotions", label: "Promociones", icon: BadgePercent });
  }
  // Campañas es simulación independiente de IA y de PEDIDOS: solo depende de
  // que los mocks estén habilitados fuera de producción.
  if (conSimulacion) {
    comercial.push({ href: "/campaigns", label: "Campañas", icon: Megaphone });
  }
  // 019 — Se mide al final de lo comercial: primero se atiende y se organiza.
  comercial.push({ href: "/results", label: "Resultados", icon: ChartColumn });

  const inteligencia: NavItem[] = [];
  if (conIa) {
    inteligencia.push(
      { href: "/agent", label: "Agente", icon: Sparkles },
      { href: "/lab", label: "Laboratorio", icon: FlaskConical }
    );
  }

  const administracion: NavItem[] = [];
  // Un miembro del equipo no puede hacer ninguno de los pasos de la guía. Y la
  // guía solo existe con el módulo de agente de IA activado (2.2): con el
  // módulo deshabilitado no se menciona al agente ni se pide proveedor de IA.
  if (conIa && (permisos ? permisos.includes("negocio.configurar") : canConfigure(role))) {
    administracion.push({ href: "/onboarding", label: "Guía de inicio", icon: ListChecks });
  }
  // Ajustes siempre está y cierra la administración: nunca se duplica.
  administracion.push(SETTINGS_ITEM);

  const groups: NavGroup[] = [
    { title: "Operación", items: operacion },
    { title: "Gestión comercial", items: comercial },
  ];
  // Un grupo sin entradas no existe: nada de encabezados huérfanos.
  if (inteligencia.length > 0) {
    groups.push({ title: "Inteligencia artificial", items: inteligencia });
  }
  groups.push({ title: "Administración", items: administracion });
  return permisos ? groups.map((g) => ({
    ...g,
    // Campañas no es un permiso: quien llama ya decidió `campanas` con `puedeVerCampanas`.
    items: g.items.filter((i) => i.href === "/campaigns" || paginaPermitida(i.href, permisos)).map((i) =>
      i.badge === "saldos" && !permisos.includes("pedidos.ver") ? { ...i, badge: undefined } : i,
    ),
  })).filter((g) => g.items.length > 0) : groups;
}

export type SettingsLink = { href: string; label: string };

export type SettingsSection = {
  title: string;
  links: SettingsLink[];
};

/** Lo que la instancia tiene encendido, según el servidor. */
export type ModulosDelMenu = {
  agenda: boolean;
  atribucion: boolean;
  instagram: boolean;
  messenger: boolean;
  tiktok: boolean;
  api: boolean;
  pedidos: boolean;
  campanas: boolean;
  agente: "activado" | "habilitado_sin_activar" | "deshabilitado";
};

/**
 * Qué recibe `settingsSections` para una persona. Lo usan la navegación real
 * (layout de Ajustes) y la vista previa de Equipo: una sola regla.
 * Sin `permisos` (política sin aplicar) decide el rol.
 */
export function argumentosDeAjustes(m: ModulosDelMenu, role: string, permisos?: readonly Permiso[]) {
  const puede = (p: Permiso) => (permisos ? permisos.includes(p) : canConfigure(role));
  const configura = puede("negocio.configurar");
  return {
    agenda: m.agenda,
    atribucion: m.atribucion,
    instagram: m.instagram,
    messenger: m.messenger,
    tiktok: m.tiktok,
    api: m.api && puede("integraciones.configurar"),
    // 143 — Quien no configura integraciones gestiona las apps que conectó.
    misApps: m.api && !puede("integraciones.configurar"),
    pagos: m.pedidos && configura,
    envios: m.pedidos && configura,
    role,
    permisos,
    agente: m.agente === "activado",
    activarAgente: m.agente === "habilitado_sin_activar" && role === "owner",
  };
}

/**
 * Ajustes en grupos: canales, agente, negocio, mensajes, pedidos, integraciones
 * y la cuenta propia. Cada canal nuevo cae en "Canales" sin tocar el resto.
 *
 * Instagram no tiene pantalla propia todavía: sus credenciales se guardan
 * por API (`/api/settings/instagram`). Cuando la tenga, va aquí tras
 * `CHANNELS`, igual que Messenger.
 */
export function settingsSections({
  agenda = false,
  atribucion = false,
  instagram = false,
  messenger = false,
  tiktok = false,
  api = false,
  misApps = false,
  pagos = false,
  envios = false,
  role,
  configura,
  agente = false,
  activarAgente = false,
  permisos,
}: {
  agenda?: boolean;
  /** 016 — "Anuncios" existe solo con la bandera ATRIBUCION. */
  atribucion?: boolean;
  /** 023 — "Instagram" solo si el canal está encendido con CHANNELS. */
  instagram?: boolean;
  /** 017 — "Messenger", igual. */
  messenger?: boolean;
  /** 022 — "TikTok", igual: solo con el canal en CHANNELS. */
  tiktok?: boolean;
  /** 069 — "API" solo con `API_V1=on` y para quien configura. */
  api?: boolean;
  /** 143 — «Apps conectadas» propias, para quien no ve «API y MCP». */
  misApps?: boolean;
  pagos?: boolean;
  /** 092 — «Empresa» e «Impresión» (remitente y formato de las etiquetas): con PEDIDOS y para quien configura. */
  envios?: boolean;
  /** Quien configura ve el camino claro a Agente aunque el menú de IA esté oculto. */
  role?: string | null;
  configura?: boolean;
  /**
   * 2.2 — El módulo de agente de IA está ACTIVADO en esta organización
   * (política de servidor, no `agent_profile.enabled`). Sin él, Ajustes no
   * menciona Agente, IA ni la guía de inicio.
   */
  agente?: boolean;
  /**
   * 2.2 — El módulo está habilitado comercialmente pero sin activar, y quien
   * mira es el responsable: se le ofrece el camino a Ajustes → activar.
   */
  activarAgente?: boolean;
  permisos?: readonly Permiso[];
}): SettingsSection[] {
  const puedeConfigurar = permisos ? permisos.includes("agente.configurar") : configura ?? canConfigure(role);
  const canales: SettingsLink[] = [];
  // 023 — "Estado" reúne todos los canales; con WhatsApp solo no aporta nada
  // que su pantalla no diga, así que no existe (ADR-001).
  if (instagram || messenger || tiktok) {
    canales.push({ href: "/settings/channels", label: "Estado" });
  }
  canales.push({ href: "/settings/whatsapp", label: "WhatsApp" });
  if (instagram) canales.push({ href: "/settings/instagram", label: "Instagram" });
  if (messenger) canales.push({ href: "/settings/messenger", label: "Messenger" });
  if (tiktok) canales.push({ href: "/settings/tiktok", label: "TikTok" });

  // 2.2 — Con el módulo de agente de IA activado, Ajustes → Agente mantiene
  // sus controles de gestión aunque las respuestas automáticas estén
  // apagadas. Sin activar, el responsable ve solo el camino a activarlo;
  // deshabilitado, ni sección ni enlaces. Agenda es un módulo aparte: si la
  // bandera está encendida conserva su enlace aunque el agente no exista.
  const enlacesAgente: SettingsLink[] = [];
  if (agente) {
    if (puedeConfigurar) enlacesAgente.push({ href: "/agent", label: "Agente" });
    enlacesAgente.push({ href: "/settings/ai", label: "IA" });
  } else if (activarAgente && role === "owner") {
    enlacesAgente.push({ href: "/settings/agent", label: "Activar agente" });
  }
  if (agenda) enlacesAgente.push({ href: "/settings/calendar", label: "Agenda" });

  // 123 — Los anuncios acompañan a los canales por los que llegan.
  if (atribucion) canales.push({ href: "/settings/ads", label: "Anuncios" });

  const negocio: SettingsLink[] = [];
  if (envios) negocio.push({ href: "/settings/company", label: "Empresa" });
  negocio.push(
    { href: "/settings/branding", label: "Marca" },
    { href: "/settings/timezone", label: "Zona horaria" },
    { href: "/settings/team", label: "Equipo" }
  );
  // 124 — La actividad del negocio es solo del Propietario.
  if (role === "owner") negocio.push({ href: "/settings/activity", label: "Actividad" });

  const mensajes: SettingsLink[] = [
    { href: "/settings/templates", label: "Plantillas" },
    // 049 — lo que el equipo inserta con «/atajo» en la Bandeja.
    { href: "/settings/quick-replies", label: "Respuestas rápidas" },
  ];

  const cobros: SettingsLink[] = [];
  if (pagos) cobros.push({ href: "/settings/payments", label: "Pagos" });
  if (envios) cobros.push({ href: "/settings/printing", label: "Impresión" });

  const secciones: SettingsSection[] = [{ title: "Canales", links: canales }];
  if (enlacesAgente.length > 0) {
    secciones.push({
      title: !agente && !activarAgente && agenda ? "Agenda" : "Agente",
      links: enlacesAgente,
    });
  }
  secciones.push(
    { title: "Mi negocio", links: negocio },
    { title: "Mensajes", links: mensajes },
    { title: "Pedidos", links: cobros },
    // 069 — llaves de la API, el MCP y las apps conectadas (claude.ai, ChatGPT…).
    { title: "Integraciones", links: api ? [{ href: "/settings/api", label: "API y MCP" }] : [] },
    // 062 — Tema, letra, tamaño y densidad (cada quien la suya).
    { title: "Mi cuenta", links: [
      { href: "/settings/appearance", label: "Apariencia" },
      { href: "/settings/password", label: "Contraseña" },
      ...(misApps ? [{ href: "/settings/apps", label: "Apps conectadas" }] : []),
    ] },
  );
  // Un grupo sin enlaces no se muestra.
  return secciones
    .map((s) => (permisos ? { ...s, links: s.links.filter((l) => paginaPermitida(l.href, permisos)) } : s))
    .filter((s) => s.links.length > 0);
}

/** Activa si la ruta es la entrada o cuelga de ella (`/inbox/cv_123`). */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
