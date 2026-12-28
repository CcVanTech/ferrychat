/**
 * 128 — El IVA de un artículo, del formulario a la pantalla. Se guarda en
 * puntos base; `null` es «sin definir»: no suma IVA y NO equivale a exento ni a
 * un 0 % elegido. Aquí no se calcula nada nuevo (`precioConIva` manda).
 */

export const TARIFAS_FIJAS = [1500, 800, 500, 0] as const;
export const TARIFA_PERSONALIZADA = "otro";

/** `""` = sin definir; `"otro"` = personalizada; el resto, una tarifa fija en puntos base. */
export type OpcionIva = "" | "1500" | "800" | "500" | "0" | typeof TARIFA_PERSONALIZADA;

export const OPCIONES_IVA: ReadonlyArray<{ valor: OpcionIva; etiqueta: string }> = [
  { valor: "", etiqueta: "Sin definir" },
  { valor: "1500", etiqueta: "15 %" },
  { valor: "800", etiqueta: "8 %" },
  { valor: "500", etiqueta: "5 %" },
  { valor: "0", etiqueta: "0 %" },
  { valor: TARIFA_PERSONALIZADA, etiqueta: "Personalizado" },
];

export type SeleccionIva = { iva: OpcionIva; taxPercent: string };

export const MENSAJE_TARIFA_INVALIDA = "Escribe una tarifa de 0 a 100, con hasta 2 decimales, o elige «Sin definir».";

export function esTarifaFija(bps: number): boolean {
  return (TARIFAS_FIJAS as readonly number[]).includes(bps);
}

/** Cómo se reabre lo guardado, sin pérdida: `taxPercent` solo se usa en «Personalizado». */
export function seleccionDeIva(bps: number | null): SeleccionIva {
  if (bps === null) return { iva: "", taxPercent: "" };
  if (esTarifaFija(bps)) return { iva: String(bps) as OpcionIva, taxPercent: "" };
  return { iva: TARIFA_PERSONALIZADA, taxPercent: String(bps / 100) };
}

/** «12,5» o «12.5» → 1250. `null` si no es una tarifa de 0 a 100 con hasta 2 decimales. */
export function leerTarifa(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpio)) return null;
  const bps = Math.round(Number(limpio) * 100);
  return bps <= 10_000 ? bps : null;
}

export function tarifaDeSeleccion({ iva, taxPercent }: SeleccionIva): { ok: true; bps: number | null } | { ok: false } {
  if (iva === "") return { ok: true, bps: null };
  if (iva !== TARIFA_PERSONALIZADA) return { ok: true, bps: Number(iva) };
  const bps = leerTarifa(taxPercent);
  return bps === null ? { ok: false } : { ok: true, bps };
}

/** «15 %», «12.5 %» o «Sin definir». */
export function textoIva(bps: number | null): string {
  return bps === null ? "Sin definir" : `${bps / 100} %`;
}
