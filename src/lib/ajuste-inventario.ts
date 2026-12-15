/**
 * 080 — Ajuste de existencia: cálculo y validación puros (sin React ni BD).
 *
 * Hoy las cantidades son enteras. Para admitir decimales basta cambiar
 * `leerCantidad` (único punto que decide qué es una cantidad válida).
 */
export type ModoAjuste = "agregar" | "quitar" | "fijar";

export const MODOS_AJUSTE: { valor: ModoAjuste; etiqueta: string }[] = [
  { valor: "agregar", etiqueta: "Agregar" },
  { valor: "quitar", etiqueta: "Quitar" },
  { valor: "fijar", etiqueta: "Fijar existencia" },
];

/**
 * Motivos por modo. El primero es el preseleccionado. Que el motivo sea
 * obligatorio o no es política de la organización, no de este catálogo.
 */
export const MOTIVOS_AJUSTE: Record<ModoAjuste, string[]> = {
  agregar: ["Compra", "Devolución", "Conteo físico", "Otro"],
  quitar: ["Venta manual", "Daño", "Merma", "Devolución", "Otro"],
  fijar: ["Conteo físico", "Daño", "Merma", "Otro"],
};

export function motivoPorDefecto(modo: ModoAjuste): string {
  return MOTIVOS_AJUSTE[modo][0] ?? "Otro";
}

/** Cantidad absoluta del campo; `null` si no es válida. Único lugar a tocar para admitir decimales. */
export function leerCantidad(texto: string, { permitirCero }: { permitirCero: boolean }): number | null {
  const limpio = texto.trim();
  if (!/^\d+$/.test(limpio)) return null;
  const n = Number(limpio);
  if (!Number.isSafeInteger(n) || n > 2_000_000_000) return null;
  if (n === 0 && !permitirCero) return null;
  return n;
}

export type ResultadoAjuste =
  | { ok: true; delta: number; despues: number; cantidad: number }
  | { ok: false; motivo: string };

export function calcularAjuste(modo: ModoAjuste, texto: string, existencia: number): ResultadoAjuste {
  const cantidad = leerCantidad(texto, { permitirCero: modo === "fijar" });
  if (texto.trim() === "") return { ok: false, motivo: "Indica una cantidad." };
  if (cantidad === null) {
    return {
      ok: false,
      motivo: modo === "fijar"
        ? "Escribe un número entero de cero en adelante."
        : "Escribe un número entero mayor que cero.",
    };
  }
  if (modo === "agregar") {
    return { ok: true, delta: cantidad, despues: existencia + cantidad, cantidad };
  }
  if (modo === "quitar") {
    if (cantidad > existencia) {
      return { ok: false, motivo: `No puedes quitar más de la existencia actual (${existencia}).` };
    }
    return { ok: true, delta: -cantidad, despues: existencia - cantidad, cantidad };
  }
  if (cantidad === existencia) {
    return { ok: false, motivo: `La existencia ya es ${existencia}: no hay nada que ajustar.` };
  }
  return { ok: true, delta: cantidad - existencia, despues: cantidad, cantidad };
}

function conSigno(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/** «Existencia 3 → 8» o, al fijar, «Existencia 3 → 12 (ajuste +9)». */
export function textoVistaPrevia(modo: ModoAjuste, existencia: number, r: ResultadoAjuste): string | null {
  if (!r.ok) return null;
  const base = `Existencia ${existencia} → ${r.despues}`;
  return modo === "fijar" ? `${base} (ajuste ${conSigno(r.delta)})` : base;
}

/** «Agregar 5», «Quitar 5», «Fijar en 12»; sin cantidad válida, solo la acción. */
export function textoBoton(modo: ModoAjuste, r: ResultadoAjuste): string {
  const verbo = modo === "agregar" ? "Agregar" : modo === "quitar" ? "Quitar" : "Fijar en";
  if (r.ok) return `${verbo} ${r.cantidad}`;
  return modo === "fijar" ? "Fijar existencia" : verbo;
}

/** Texto que viaja al servidor: el motivo y, si hay, la nota. Nunca vacío. */
export function motivoParaEnviar(motivo: string, nota: string): string {
  const n = nota.trim();
  const m = motivo.trim() || "Otro";
  return (n ? `${m}: ${n}` : m).slice(0, 300);
}
