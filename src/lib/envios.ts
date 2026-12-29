import { z } from "zod";
import { esFechaValida, etiquetaDeFecha, opcionDeFecha } from "@/lib/pedidos-entrega";
import { ESTADOS_DE_ENVIO } from "@/lib/negocio-ajustes";
import { ZONA_POR_DEFECTO, formatearFecha } from "@/lib/fechas";

/**
 * 092 — Lógica pura de Envíos (sin React ni red): qué pedidos se despachan,
 * en qué día y cómo se agrupan.
 *
 * Supuestos (documentados en specs/092-envios-y-etiquetas/spec.md):
 *  - Se despachan los pedidos A DOMICILIO en Confirmado o Preparando.
 *  - Día de despacho = `ship_date` si está fijado; si no, `delivery_date`;
 *    si ninguno, el grupo «Sin fecha».
 *  - El estado de envío («Pendiente» / «En camino») es independiente del
 *    `status` del pedido: nunca lo toca.
 */

export const ESTADOS_DE_DESPACHO = ["confirmado", "preparando"] as const;
export type EstadoDeEnvio = (typeof ESTADOS_DE_ENVIO)[number];

export const ETIQUETA_DE_ENVIO: Record<EstadoDeEnvio, string> = {
  pendiente: "Por enviar",
  en_camino: "En camino",
};

export const TOPE_DE_PEDIDOS_POR_CAMBIO = 100;

/** ¿Entra en Envíos (y admite etiqueta)? */
export function esEnvioElegible(p: { status: string; deliveryType: string }): boolean {
  return p.deliveryType === "domicilio" && (ESTADOS_DE_DESPACHO as readonly string[]).includes(p.status);
}

/** Día de despacho (`AAAA-MM-DD`) o `null` si no hay ninguno. */
export function diaDeDespacho(p: { shipDate?: string | null; deliveryDate?: string | null }): string | null {
  return p.shipDate || p.deliveryDate || null;
}

/** De dónde sale el día mostrado: lo fijado en Envíos, la fecha pactada con el cliente o nada. */
export function origenDelDia(p: { shipDate?: string | null; deliveryDate?: string | null }): "despacho" | "entrega" | null {
  return p.shipDate ? "despacho" : p.deliveryDate ? "entrega" : null;
}

export type GrupoDeDia<T> = { dia: string | null; pedidos: T[] };

/**
 * Agrupa por día de despacho: días ascendentes y «Sin fecha» (`dia: null`) al
 * final. Dentro de cada día se conserva el orden de entrada.
 */
export function agruparPorDia<T extends { shipDate?: string | null; deliveryDate?: string | null }>(
  pedidos: readonly T[]
): GrupoDeDia<T>[] {
  const porDia = new Map<string | null, T[]>();
  for (const p of pedidos) {
    const dia = diaDeDespacho(p);
    const grupo = porDia.get(dia);
    if (grupo) grupo.push(p); else porDia.set(dia, [p]);
  }
  const dias = [...porDia.keys()].filter((d): d is string => d !== null).sort();
  const grupos = dias.map((dia) => ({ dia, pedidos: porDia.get(dia)! }));
  const sinFecha = porDia.get(null);
  return sinFecha ? [...grupos, { dia: null, pedidos: sinFecha }] : grupos;
}

const fechaSchema = z.string().refine(esFechaValida, "Fecha inválida (usa AAAA-MM-DD)");

/** Cambio de uno o varios pedidos: al menos una de las dos llaves; `shipDate: null` borra la fecha de despacho. */
export const cambioDeEnvioSchema = z.strictObject({
  orderIds: z.array(z.string().min(1).max(100)).min(1).max(TOPE_DE_PEDIDOS_POR_CAMBIO)
    .refine((ids) => new Set(ids).size === ids.length, "Hay pedidos repetidos"),
  shipDate: fechaSchema.nullable().optional(),
  shipmentState: z.enum(ESTADOS_DE_ENVIO).optional(),
}).refine((c) => c.shipDate !== undefined || c.shipmentState !== undefined, {
  message: "Indica el día de despacho o el estado de envío",
});
export type CambioDeEnvio = z.infer<typeof cambioDeEnvioSchema>;

/**
 * Título del grupo: «Hoy · lunes 21 dic», «Mañana · martes 22 dic»,
 * «viernes 25 dic» (o con año si no es el actual) o «Sin fecha». El día de la
 * semana sale del calendario (la fecha no lleva zona).
 */
export function tituloDeDia(dia: string | null, ahora: Date, zona: string = ZONA_POR_DEFECTO): string {
  if (!dia || !esFechaValida(dia)) return "Sin fecha";
  const [anio, mes, d] = dia.split("-").map(Number) as [number, number, number];
  const semana = new Intl.DateTimeFormat("es", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(anio, mes - 1, d)));
  const corta = etiquetaDeFecha(dia, ahora, zona);
  const sinRelativo = formatearFecha(dia, { zona, hoy: ahora });
  // «Hoy» y «Mañana» no traen fecha: se les agrega; «21 dic» ya la trae.
  const opcion = opcionDeFecha(dia, ahora, zona);
  return opcion === "hoy" || opcion === "manana" ? `${corta} · ${semana} ${sinRelativo}` : `${semana} ${sinRelativo}`;
}

// ---------- pie de tarjeta y contador de impresión ----------

export type OpcionesFechaEnvio = { zona?: string; hoy?: Date | string };

/** Fecha corta para el pie de la tarjeta («22 dic» / «22 dic, 2027»); «Sin fecha» si no es válida. */
export function fechaCortaDeDespacho(
  dia: string | null | undefined,
  opts: OpcionesFechaEnvio = {}
): string {
  const zona = opts.zona ?? ZONA_POR_DEFECTO;
  return dia && esFechaValida(dia) ? formatearFecha(dia, { zona, hoy: opts.hoy }) : "Sin fecha";
}

/**
 * Pie «Despacho» de una tarjeta: el día efectivo y, si sale de la fecha de
 * entrega del pedido, lo dice. Sin ninguno de los dos, «Despacho: sin fecha».
 */
export function textoDeDespacho(
  p: { shipDate?: string | null; deliveryDate?: string | null },
  opts: OpcionesFechaEnvio = {}
): string {
  const dia = diaDeDespacho(p);
  if (!dia || !esFechaValida(dia)) return "Despacho: sin fecha";
  const base = `Despacho: ${fechaCortaDeDespacho(dia, opts)}`;
  return origenDelDia(p) === "entrega" ? `${base} · toma la fecha de entrega` : base;
}

export type FormaDeBadge = "circulo" | "capsula";

/**
 * Contador del botón Imprimir: 0 y 1–9 en círculo, 10 o más en cápsula. El
 * texto siempre está (aunque sea «0») para reservar el espacio y no mover la
 * barra al seleccionar.
 */
export function badgeDeImpresion(cantidad: number): { texto: string; forma: FormaDeBadge } {
  const n = Number.isFinite(cantidad) && cantidad > 0 ? Math.floor(cantidad) : 0;
  return { texto: String(n), forma: n >= 10 ? "capsula" : "circulo" };
}

/** Nombre accesible contextual del botón Imprimir según la selección. */
export function etiquetaDeImpresion(cantidad: number): string {
  const n = Number.isFinite(cantidad) && cantidad > 0 ? Math.floor(cantidad) : 0;
  if (n === 0) return "Imprimir etiquetas: ningún pedido seleccionado";
  return `Imprimir etiquetas: ${n} ${n === 1 ? "pedido seleccionado" : "pedidos seleccionados"}`;
}

// ---------- regreso desde la vista de etiquetas ----------

/** Orígenes admitidos para «Volver» desde la vista de etiquetas (allowlist). */
export const ORIGENES_DE_VUELTA = ["envios", "pedido"] as const;
export type OrigenDeVuelta = (typeof ORIGENES_DE_VUELTA)[number];

/** Pestañas del cajón de un pedido a las que se puede regresar (allowlist). */
export const PESTANAS_DE_VUELTA = ["pedido", "entrega", "cobro"] as const;
export type PestanaDeVuelta = (typeof PESTANAS_DE_VUELTA)[number];

/** Forma de un id de pedido (`ord_` + cuerpo alfanumérico); nada que pueda salirse de la ruta. */
const ID_PEDIDO_VUELTA_RE = /^ord_[0-9A-Za-z]{6,32}$/;

/** Lee el parámetro `volver`: cualquier valor fuera de la allowlist cae a `null`. */
export function origenDeVuelta(valor: unknown): OrigenDeVuelta | null {
  if (typeof valor !== "string") return null;
  return (ORIGENES_DE_VUELTA as readonly string[]).includes(valor) ? (valor as OrigenDeVuelta) : null;
}

/** Lee `pedido`: solo un id con la forma de los de pedido; si no, `null`. */
export function pedidoDeVuelta(valor: unknown): string | null {
  return typeof valor === "string" && ID_PEDIDO_VUELTA_RE.test(valor) ? valor : null;
}

/** Lee `tab`: solo una pestaña conocida; si no, `null`. */
export function pestanaDeVuelta(valor: unknown): PestanaDeVuelta | null {
  if (typeof valor !== "string") return null;
  return (PESTANAS_DE_VUELTA as readonly string[]).includes(valor) ? (valor as PestanaDeVuelta) : null;
}

/** Enlace a la vista de etiquetas de UN pedido abierto en su cajón, con el retorno al mismo pedido y pestaña. */
export function hrefEtiquetaDePedido(id: string, pestana?: PestanaDeVuelta | null): string {
  const base = `/imprimir/etiquetas?ids=${encodeURIComponent(id)}`;
  if (!pedidoDeVuelta(id)) return base;
  return `${base}&volver=pedido&pedido=${encodeURIComponent(id)}&tab=${pestanaDeVuelta(pestana) ?? "pedido"}`;
}

/**
 * A dónde y con qué texto lleva «Volver»; sin origen conocido, a Pedidos.
 * Con origen `pedido` exige un id y una pestaña válidos: si no, cae a Pedidos.
 */
export function destinoDeVuelta(
  origen: OrigenDeVuelta | null | undefined,
  pedido?: unknown,
  pestana?: unknown,
): { href: string; etiqueta: string } {
  if (origen === "envios") return { href: "/orders?vista=envios", etiqueta: "Volver a Envíos" };
  const id = origen === "pedido" ? pedidoDeVuelta(pedido) : null;
  if (id) {
    return { href: `/orders?pedido=${encodeURIComponent(id)}&tab=${pestanaDeVuelta(pestana) ?? "pedido"}`, etiqueta: "Volver al pedido" };
  }
  return { href: "/orders", etiqueta: "Volver a Pedidos" };
}

// ---------- selección de Envíos en sessionStorage ----------

export type AlmacenDeSeleccion = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const CLAVE_SELECCION_ENVIOS = "ferrychat.envios.seleccion";
const MAX_IDS_GUARDADOS = 500;

function idsDeSeleccion(crudo: string | null): string[] {
  if (!crudo) return [];
  try {
    const valor: unknown = JSON.parse(crudo);
    if (!Array.isArray(valor)) return [];
    const ids = valor.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 200);
    return [...new Set(ids)].slice(0, MAX_IDS_GUARDADOS);
  } catch {
    return [];
  }
}

export function leerSeleccionEnvios(almacen: AlmacenDeSeleccion | null): string[] {
  if (!almacen) return [];
  try {
    return idsDeSeleccion(almacen.getItem(CLAVE_SELECCION_ENVIOS));
  } catch {
    return [];
  }
}

/** Guarda los ids elegidos (sin repetidos ni vacíos). Devuelve si el navegador lo aceptó. */
export function guardarSeleccionEnvios(ids: readonly string[], almacen: AlmacenDeSeleccion | null): boolean {
  if (!almacen) return false;
  const limpios = [...new Set(ids.filter((id) => id.length > 0 && id.length <= 200))].slice(0, MAX_IDS_GUARDADOS);
  if (limpios.length === 0) return false;
  try {
    almacen.setItem(CLAVE_SELECCION_ENVIOS, JSON.stringify(limpios));
    return true;
  } catch {
    return false;
  }
}

export function limpiarSeleccionEnvios(almacen: AlmacenDeSeleccion | null): void {
  if (!almacen) return;
  try {
    almacen.removeItem(CLAVE_SELECCION_ENVIOS);
  } catch {
    // Sin almacenamiento no hay nada que limpiar.
  }
}

/** Devuelve la selección guardada y borra la clave (es de un solo uso). */
export function consumirSeleccionEnvios(almacen: AlmacenDeSeleccion | null): string[] {
  const ids = leerSeleccionEnvios(almacen);
  limpiarSeleccionEnvios(almacen);
  return ids;
}

/** sessionStorage tolerante a SSR y a navegadores que lo bloquean. */
export function almacenDeSesion(): AlmacenDeSeleccion | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// ---------- menú «Acciones» de la tarjeta ----------

/**
 * Enlaces de «Llamar» y «WhatsApp» a partir del teléfono del contacto, o `null` si no hay uno
 * utilizable (un contacto de Instagram o Messenger no tiene teléfono). WhatsApp pide solo dígitos
 * con el código de país; `tel:` conserva el «+» inicial.
 */
export function enlacesDeContacto(telefono: string | null | undefined): { tel: string; whatsapp: string } | null {
  const digitos = (telefono ?? "").replace(/\D/g, "");
  if (digitos.length < 7) return null;
  return { tel: `tel:+${digitos}`, whatsapp: `https://wa.me/${digitos}` };
}

export const MENSAJE_ENVIO_EN_CAMINO =
  "El envío está En camino. Márcalo como «Por enviar» en Envíos (cuando la mercancía haya vuelto) y después cancela o vuelve a borrador.";
