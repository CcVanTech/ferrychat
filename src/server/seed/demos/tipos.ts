import type { Branding } from "@/lib/branding";
import type { schema } from "@/lib/db";
import type { EstadoPedido } from "@/lib/pedidos-transiciones";
import type { DireccionDeContacto, ORIGENES_DE_CONTACTO } from "@/lib/negocio-ajustes";

/** Tipos de los negocios de demostración (solo forma; sin lógica ni BD). */

export type HandoffReason = NonNullable<typeof schema.conversation.$inferInsert.handoffReason>;
export type DemoUbicacion = { latitude: number; longitude: number; name: string; address: string };
export type DemoMessage = {
  dir: "in" | "out";
  text: string;
  hoursAgo: number;
  ai?: boolean;
  /** Saliente que no es de la IA: `manual` (app del teléfono) o `template` (plantilla); sin esto, `operator`. */
  origin?: "manual" | "template";
  /** Mensaje de ubicación (no necesita archivo: viaja en el `payload`); `text` queda como pie. */
  ubicacion?: DemoUbicacion;
  /** Posición (0-based) del mensaje de este mismo hilo al que responde (cita). */
  responde?: number;
};
export type DemoNota = { texto: string; hoursAgo: number };
/** Situación de la conversación más allá del hilo: quién la lleva y por qué. */
export type DemoEstado = {
  /** Traspaso abierto: la IA deja de contestar con este motivo (`HANDOFF_LABELS`). */
  handoff?: { reason: HandoffReason; hoursAgo: number };
  /** Pausa de la IA con fecha: horas hacia el futuro desde hoy. */
  pausaHoras?: number;
  /** Mensajes sin leer; por omisión, 1 si el último mensaje es del cliente. */
  sinLeer?: number;
};
export type DemoContact = {
  phone: string;
  name: string;
  notes?: string;
  origin?: (typeof ORIGENES_DE_CONTACTO)[number];
  email?: string;
  /** 133 — datos ficticios del cliente. */
  ciudad?: string;
  cedula?: string;
  direcciones?: DireccionDeContacto[];
  stage: string;
  thread: DemoMessage[];
  estado?: DemoEstado;
  notas?: DemoNota[];
  fijado?: boolean;
  priority?: "alta" | "media" | "baja";
  /** Monto del trato en unidades menores de la moneda de la demo. */
  amountMinor?: number;
};
export type DemoKb = {
  kind: "qa" | "block";
  question?: string;
  answer?: string;
  content?: string;
};
export type DemoCase = {
  persona: string;
  veredicto: "verde" | "amarillo" | "rojo";
  hallazgos: unknown[];
  transcript: { role: string; text: string }[];
};
export type DemoProfile = {
  name: string;
  tone: string;
  instructions: string;
  escalationRules: string;
  greeting: string;
  tools: string[];
};
export type DemoQuickReply = { atajo: string; texto: string };
/** Artículo del catálogo demo; el dinero va en unidades menores. */
export type DemoArticulo = {
  sku: string;
  name: string;
  unit: string;
  priceMinor: number;
  taxRateBps: number | null;
  costMinor?: number;
  familia?: string;
  descripcion?: string;
  reposicionEnDias?: number;
  stock: number;
  minimumStock: number;
  /** 081 — Nombre de una categoría de `categorias` de la misma demo. */
  categoria?: string;
  /** 081 — Clave de `inventario-iconos.ts`; se muestra mientras no haya foto. */
  icon?: string;
  /** 081 — Ajuste de la foto y fondo del mosaico (`inventario-apariencia.ts`). */
  fit?: "cover" | "contain";
  bg?: string;
};
/** 081 — Categoría del catálogo demo; el orden del arreglo es su posición. */
export type DemoCategoria = { name: string; icon: string };
export type DemoFamilia = { name: string; madre?: string; icon: string };
export type DemoPromo = {
  code: string;
  description: string;
  network: "instagram" | "facebook" | "tiktok";
  percentBps: number;
  familia?: string;
  desdeDias: number;
  hastaDias: number;
  maxUses: number;
};
/**
 * Movimiento manual de existencia de la demo (compra a proveedor, merma,
 * devolución…). Se siembra después del alta y antes de los pedidos, del más
 * viejo (`daysAgo` mayor) al más nuevo, para que el libro tenga una
 * trazabilidad rica y sus saldos sean cronológicos. `delta` nunca es 0 y el
 * resultado no puede quedar negativo.
 */
export type DemoAjuste = {
  sku: string;
  delta: number;
  reason: string;
  daysAgo: number;
};
/**
 * Pedido demo colgado de la conversación de un contacto. La cantidad de
 * movimientos la deriva el seed del estado final (confirmar descuenta,
 * cancelar repone), igual que el servicio real.
 */
export type DemoPedido = {
  phone: string;
  status: EstadoPedido;
  hoursAgo: number;
  deliveryAddress?: string;
  entrega?: {
    tipo: "retiro" | "domicilio";
    dia?: number;
    despachoDia?: number;
    enCamino?: boolean;
  };
  modalidad?: NonNullable<typeof schema.customerOrder.$inferInsert.collectionMode>;
  promo?: string;
  abonos?: Array<{
    monto: number | "saldo";
    metodo: "efectivo" | "transferencia" | "tarjeta";
    referencia?: string;
    motivoAnulacion?: string;
  }>;
  devolucion?: { monto: number; motivo: string };
  seguimientoEnDias?: number;
  /** 133 — nota interna del seguimiento (requiere fecha). */
  notaSeguimiento?: string;
  lines: Array<{ sku: string; quantity: number }>;
};
/**
 * Datos de la organización que acompañan a la demo. Solo se tocan los que la
 * demo declara: una demo sin `branding` deja la marca existente intacta.
 */
export type DemoOrg = { branding?: Branding };

export type DemoClave = "ferreteria" | "ferreteria-ec" | "agencia";

export type Demo = {
  clave: DemoClave;
  nombre: string;
  contactos: DemoContact[];
  kb: DemoKb[];
  perfil: DemoProfile;
  casos: DemoCase[];
  score: number;
  quickReplies: DemoQuickReply[];
  org?: DemoOrg;
  categorias?: DemoCategoria[];
  familias?: DemoFamilia[];
  promos?: DemoPromo[];
  zonaHoraria?: string;
  inventario?: DemoArticulo[];
  ajustes?: DemoAjuste[];
  pedidos?: DemoPedido[];
};

export type Apariencia = Pick<DemoArticulo, "categoria" | "icon" | "fit" | "bg">;
