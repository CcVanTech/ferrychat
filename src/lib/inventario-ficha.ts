import { LOCALE_NUMEROS } from "@/lib/region";
import { z } from "zod";

export const MAX_DESCRIPCION_ARTICULO = 2_000;
export const descripcionArticuloSchema = z.string().trim()
  .max(MAX_DESCRIPCION_ARTICULO, `La descripción admite hasta ${MAX_DESCRIPCION_ARTICULO} caracteres.`)
  .nullable().transform((texto) => texto || null);

/** Trabaja en centavos enteros, incluso si el total supera el entero seguro. */
export function precioConIva(priceMinor: number, taxRateBps: number | null): bigint {
  const base = BigInt(priceMinor);
  return base + (base * BigInt(taxRateBps ?? 0) + 5_000n) / 10_000n;
}

export function formatearPrecioArticulo(centavos: bigint, currency: string): string {
  const fraccion = (centavos % 100n).toString().padStart(2, "0");
  const entero = centavos / 100n;
  try {
    return new Intl.NumberFormat(LOCALE_NUMEROS, {
      style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).formatToParts(entero).map((parte) => parte.type === "fraction" ? fraccion : parte.value).join("");
  } catch {
    return `${entero}.${fraccion} ${currency}`;
  }
}
