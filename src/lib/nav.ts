import {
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
 * cada día, lo comercial, la inteligencia artificial (solo si el interruptor
 * real del agente está encendido) y la administración, con Ajustes al final.
 */
export function appNavGroups({
  agenda = false,
  pedidos = false,
  campanas = false,
  agente = false,
  simulacion,
  ia,
  role,
}: {
  /** 015 — "Citas" solo existe si esta instancia encendió la agenda. */
  agenda?: boolean;
  pedidos?: boolean;
  /** Campañas simuladas: solo si los mocks están habilitados fuera de producción. */
  campanas?: boolean;
  /**
   * Interruptor real del agente (`agent_profile.enabled`), resuelto por el
   * servidor. No confundir con tener proveedor de IA configurado ni con la
   * pausa de una conversación concreta.
   */
  agente?: boolean;
  /** Sinónimos admitidos por el modelo puro; la UI pasa `campanas` y `agente`. */
  simulacion?: boolean;
  ia?: boolean;
  /** #86 — La guía de inicio solo para quien puede configurar. */
  role?: string | null;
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
  // Un miembro del equipo no puede hacer ninguno de los pasos de la guía.
  if (canConfigure(role)) {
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
  return groups;
}

export type SettingsLink = { href: string; label: string };

export type SettingsSection = {
  title: string;
  links: SettingsLink[];
};

/**
 * Ajustes en tres secciones: por dónde entran los mensajes, qué hace el agente
 * con ellos y lo que es del negocio. Una pestaña por canal no escala; una
 * sección por canal, sí: cada canal nuevo cae en "Canales" sin tocar el resto.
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
  pagos = false,
  envios = false,
  role,
  configura,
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
  pagos?: boolean;
  /** 092 — «Empresa» e «Impresión» (remitente y formato de las etiquetas): con PEDIDOS y para quien configura. */
  envios?: boolean;
  /** Quien configura ve el camino claro a Agente aunque el menú de IA esté oculto. */
  role?: string | null;
  configura?: boolean;
}): SettingsSection[] {
  const puedeConfigurar = configura ?? canConfigure(role);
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

  // #85 — el proveedor de IA se configura aquí; el entorno queda de respaldo.
  // Si el interruptor del agente está apagado, su grupo no aparece en el menú
  // principal: desde Ajustes quien configura conserva el camino para
  // encenderlo y volver a apagarlo.
  const agente: SettingsLink[] = [];
  if (puedeConfigurar) agente.push({ href: "/agent", label: "Agente" });
  agente.push({ href: "/settings/ai", label: "IA" });
  if (agenda) agente.push({ href: "/settings/calendar", label: "Agenda" });

  const negocio: SettingsLink[] = [
    { href: "/settings/branding", label: "Marca" },
    // 062 — Tema, letra, tamaño y densidad (cada quien la suya).
    { href: "/settings/appearance", label: "Apariencia" },
    { href: "/settings/templates", label: "Plantillas" },
    // 049 — lo que el equipo inserta con «/atajo» en la Bandeja.
    { href: "/settings/quick-replies", label: "Respuestas rápidas" },
    { href: "/settings/team", label: "Equipo" },
  ];
  if (atribucion) negocio.push({ href: "/settings/ads", label: "Anuncios" });
  if (pagos) negocio.push({ href: "/settings/payments", label: "Pagos" });
  if (envios) {
    negocio.push({ href: "/settings/company", label: "Empresa" });
    negocio.push({ href: "/settings/printing", label: "Impresión" });
  }
  // 069 — llaves de la API, el MCP y las apps conectadas (claude.ai, ChatGPT…).
  if (api) negocio.push({ href: "/settings/api", label: "API y MCP" });

  return [
    { title: "Canales", links: canales },
    { title: "Agente", links: agente },
    { title: "Negocio", links: negocio },
  ];
}

/** Activa si la ruta es la entrada o cuelga de ella (`/inbox/cv_123`). */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
