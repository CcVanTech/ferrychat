import { MENSAJE_TARIFA_INVALIDA, seleccionDeIva, tarifaDeSeleccion, type SeleccionIva } from "@/lib/inventario-iva";
import { parseMoneyToCents } from "@/lib/money";

/** Edición de precio, IVA y mínimo de un artículo: formulario ↔ cuerpo del PATCH. */

export type FormularioArticulo = SeleccionIva & { price: string; minimumStock: string };

export type EdicionArticulo = { priceMinor: number; taxRateBps: number | null; minimumStock: number };

export function formularioDe(item: {
  priceMinor: number; taxRateBps: number | null; minimumStock: number;
}): FormularioArticulo {
  return {
    price: (item.priceMinor / 100).toFixed(2),
    ...seleccionDeIva(item.taxRateBps),
    minimumStock: String(item.minimumStock),
  };
}

export type ValidacionEdicion =
  | { ok: true; datos: EdicionArticulo }
  | { ok: false; campo: "price" | "taxPercent" | "minimumStock"; mensaje: string };

export function validarEdicion(form: FormularioArticulo): ValidacionEdicion {
  const priceMinor = parseMoneyToCents(form.price);
  if (priceMinor === null) return { ok: false, campo: "price", mensaje: "Revisa el precio." };
  const tarifa = tarifaDeSeleccion(form);
  if (!tarifa.ok) return { ok: false, campo: "taxPercent", mensaje: MENSAJE_TARIFA_INVALIDA };
  const minimumStock = Number(form.minimumStock);
  if (!form.minimumStock.trim() || !Number.isInteger(minimumStock) || minimumStock < 0) {
    return { ok: false, campo: "minimumStock", mensaje: "El mínimo debe ser un número entero, cero o mayor." };
  }
  return {
    ok: true,
    datos: {
      priceMinor,
      taxRateBps: tarifa.bps,
      minimumStock,
    },
  };
}
