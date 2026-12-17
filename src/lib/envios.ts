/** Pedidos y envíos: estados, semana de despacho y formatos de etiqueta. Puro. */

export type PedidoEnvio = {
  status: string;
  deliveryType: string;
  shipDate: string | null;
  shipmentState: string | null;
  totalMinor: number;
  paidMinor: number;
};

export type EstadoEnvio = "pendiente" | "preparando" | "en_camino" | "entregado";

export const ETIQUETA_ENVIO: Record<EstadoEnvio, string> = {
  pendiente: "Pendiente",
  preparando: "Preparando",
  en_camino: "En camino",
  entregado: "Entregado",
};

/** Estado del envío: «En camino» manda sobre el estado del pedido mientras no se entregue. */
export function estadoDeEnvio(p: Pick<PedidoEnvio, "status" | "shipmentState">): EstadoEnvio {
  if (p.status === "entregado") return "entregado";
  if (p.shipmentState === "en_camino") return "en_camino";
  return p.status === "preparando" ? "preparando" : "pendiente";
}

/** ¿Entra en la pantalla de envíos? A domicilio y ya confirmado. */
export const esEnvio = (p: Pick<PedidoEnvio, "status" | "deliveryType">) =>
  p.deliveryType === "domicilio" && ["confirmado", "preparando", "entregado"].includes(p.status);

/** Lo que falta cobrar de un pedido que ya cuenta. */
export const saldoDePedido = (p: Pick<PedidoEnvio, "status" | "totalMinor" | "paidMinor">) =>
  ["confirmado", "preparando", "entregado"].includes(p.status) ? Math.max(0, p.totalMinor - p.paidMinor) : 0;

export type EstadoPago = "sin_pagar" | "abono" | "completo" | "nada";

export function estadoDePago(p: Pick<PedidoEnvio, "status" | "totalMinor" | "paidMinor">): EstadoPago {
  if (!["confirmado", "preparando", "entregado"].includes(p.status)) return "nada";
  if (p.paidMinor <= 0) return p.totalMinor > 0 ? "sin_pagar" : "completo";
  return p.paidMinor >= p.totalMinor ? "completo" : "abono";
}

const dia = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
export const aDiaLocal = dia;

/** Lunes a domingo de la semana de `base`, desplazada `semanas`. */
export function semanaDe(base: Date, semanas = 0): Array<{ fecha: string; corto: string }> {
  const lunes = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7) + semanas * 7);
  return ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((corto, i) => ({
    corto,
    fecha: dia(new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i)),
  }));
}

export type FormatoEtiqueta = "a4" | "termica";
export const MIN_POR_HOJA = 4;
export const MAX_POR_HOJA = 16;

/** Cuadrícula automática de una hoja A4 con `n` etiquetas: 4 = 2×2, 8 = 2×4, 16 = 4×4. */
export function cuadricula(n: number): { columnas: number; filas: number; porHoja: number } {
  const porHoja = Math.min(MAX_POR_HOJA, Math.max(MIN_POR_HOJA, Math.round(n) || 8));
  const columnas = porHoja <= 8 ? 2 : porHoja <= 12 ? 3 : 4;
  return { columnas, filas: Math.ceil(porHoja / columnas), porHoja };
}

/** Medidas de cada etiqueta; en A4 salen de la cuadrícula. */
export function medidasDe(formato: FormatoEtiqueta, porHoja: number) {
  if (formato === "termica") return { anchoMm: 100, altoMm: 150, porHoja: 1, columnas: 1, filas: 1, pagina: "100mm 150mm" };
  const c = cuadricula(porHoja);
  return { anchoMm: 210 / c.columnas, altoMm: 297 / c.filas, porHoja: c.porHoja, columnas: c.columnas, filas: c.filas, pagina: "A4" };
}

/** Escala del texto: 1 = etiqueta térmica; se reduce con el tamaño para que nada se corte. */
export function escalaDe(anchoMm: number, altoMm: number): number {
  if (anchoMm >= 100 && altoMm >= 140) return 1;
  return 0.62 * Math.min(anchoMm / 105, altoMm / 74.25, 1.6);
}

export const NOMBRE_FORMATO: Record<FormatoEtiqueta, string> = { a4: "Hoja A4", termica: "Térmica 10 × 15 cm" };

/** Reparte las etiquetas en hojas; con `salto` las primeras casillas quedan vacías. */
export function repartirEnHojas<T>(etiquetas: readonly T[], porHoja: number, salto = 0): Array<Array<T | null>> {
  const celdas: Array<T | null> = [...Array<null>(Math.max(0, salto % porHoja)).fill(null), ...etiquetas];
  const hojas: Array<Array<T | null>> = [];
  for (let i = 0; i < celdas.length; i += porHoja) hojas.push(celdas.slice(i, i + porHoja));
  return hojas;
}
