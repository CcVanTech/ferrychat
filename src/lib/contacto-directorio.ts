import { ETIQUETA_ORIGEN, esOrigenContacto } from "@/lib/origen-contacto";
import { formatPhone } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";

/**
 * 091 — Columnas calculadas del directorio de Contactos (sin React ni red).
 *
 * El servidor (`GET /api/contacts`) ya entrega `origin`, `ciudad` (de la
 * dirección principal) y `pedidos` (los que no son borrador ni cancelado)
 * agregados en una sola consulta. Aquí se convierten en texto de presentación:
 * una celda vacía es un hueco honesto («—»), nunca un dato inventado.
 */

/** Etiqueta en español del origen; cadena vacía si no hay dato o es desconocido. */
export function etiquetaOrigen(origen: string | null | undefined): string {
  if (!origen) return "";
  return esOrigenContacto(origen) ? ETIQUETA_ORIGEN[origen] : "";
}

/** Ciudad de la dirección principal; cadena vacía si no hay o viene en blanco. */
export function ciudadDirectorio(ciudad: string | null | undefined): string {
  return ciudad?.trim() ?? "";
}

/** Cantidad de pedidos para el directorio; 0 cuando no hay (o no se calculó). */
export function pedidosDirectorio(n: number | null | undefined): number {
  return typeof n === "number" && n > 0 ? n : 0;
}

/**
 * Los cuatro datos que muestra el directorio, ya formateados y con el vacío
 * resuelto a «—» (los pedidos, un «0» literal: cero pedidos es un dato cierto).
 */
export function datosDirectorio(c: {
  phone: string | null;
  ciudad?: string | null;
  origin?: string | null;
  pedidos?: number;
}): { telefono: string; ciudad: string; origen: string; pedidos: string } {
  return {
    telefono: formatPhone(c.phone),
    ciudad: ciudadDirectorio(c.ciudad) || "—",
    origen: etiquetaOrigen(c.origin) || "—",
    pedidos: String(pedidosDirectorio(c.pedidos)),
  };
}

/**
 * 091 — Columnas a pintar en una fila del directorio. Teléfono y Pedidos van
 * SIEMPRE (un «Sin teléfono» y un «0» son datos ciertos); Ciudad, Origen y
 * Saldo solo cuando hay dato (Ciudad/Origen sin dato se omiten; el Saldo solo
 * aparece cuando es > 0), para no llenar de «—» las filas escasas en el teléfono.
 */
export type ColumnaDirectorio = { etiqueta: "Teléfono" | "Ciudad" | "Origen" | "Pedidos" | "Saldo"; valor: string };

export function columnasDirectorio(c: {
  phone: string | null;
  ciudad?: string | null;
  origin?: string | null;
  pedidos?: number;
  saldoMinor?: number | null;
  currency?: string;
}): ColumnaDirectorio[] {
  const d = datosDirectorio(c);
  const columnas: ColumnaDirectorio[] = [{ etiqueta: "Teléfono", valor: d.telefono }];
  const ciudad = ciudadDirectorio(c.ciudad);
  if (ciudad) columnas.push({ etiqueta: "Ciudad", valor: ciudad });
  const origen = etiquetaOrigen(c.origin);
  if (origen) columnas.push({ etiqueta: "Origen", valor: origen });
  columnas.push({ etiqueta: "Pedidos", valor: d.pedidos });
  if (c.saldoMinor && c.saldoMinor > 0 && c.currency) {
    columnas.push({ etiqueta: "Saldo", valor: formatMoneyCents(c.saldoMinor, c.currency) ?? "" });
  }
  return columnas;
}
