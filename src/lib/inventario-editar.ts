import { parseMoneyToCents } from "@/lib/money";

/** Edición de precio, IVA y mínimo de un artículo: formulario ↔ cuerpo del PATCH. */

export type FormularioArticulo = { price: string; taxPercent: string; minimumStock: string };

export type EdicionArticulo = { priceMinor: number; taxRateBps: number | null; minimumStock: number };

export function formularioDe(item: {
  priceMinor: number; taxRateBps: number | null; minimumStock: number;
}): FormularioArticulo {
  return {
    price: (item.priceMinor / 100).toFixed(2),
    taxPercent: item.taxRateBps === null ? "" : String(item.taxRateBps / 100),
    minimumStock: String(item.minimumStock),
  };
}

export type ValidacionEdicion =
  | { ok: true; datos: EdicionArticulo }
  | { ok: false; campo: keyof FormularioArticulo; mensaje: string };

export function validarEdicion(form: FormularioArticulo): ValidacionEdicion {
  const priceMinor = parseMoneyToCents(form.price);
  if (priceMinor === null) return { ok: false, campo: "price", mensaje: "Revisa el precio." };
  const taxPercent = form.taxPercent.trim() ? Number(form.taxPercent) : null;
  if (taxPercent !== null && (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100)) {
    return { ok: false, campo: "taxPercent", mensaje: "El IVA debe estar entre 0 y 100." };
  }
  const minimumStock = Number(form.minimumStock);
  if (!form.minimumStock.trim() || !Number.isInteger(minimumStock) || minimumStock < 0) {
    return { ok: false, campo: "minimumStock", mensaje: "El mínimo debe ser un número entero, cero o mayor." };
  }
  return {
    ok: true,
    datos: {
      priceMinor,
      taxRateBps: taxPercent === null ? null : Math.round(taxPercent * 100),
      minimumStock,
    },
  };
}

/** «15 %» o «Sin IVA». */
export function textoIva(taxRateBps: number | null): string {
  return taxRateBps === null ? "Sin IVA" : `${taxRateBps / 100} %`;
}
