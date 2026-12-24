export const ESTADOS_EVENTO_CONSENTIMIENTO = ["otorgado", "retirado"] as const;
export const ORIGENES_CONSENTIMIENTO = ["whatsapp", "otro_canal_escrito", "llamada", "presencial", "formulario"] as const;

export type EstadoEventoConsentimiento = (typeof ESTADOS_EVENTO_CONSENTIMIENTO)[number];
export type OrigenConsentimiento = (typeof ORIGENES_CONSENTIMIENTO)[number];
export type EstadoConsentimiento = "sin_registro" | "otorgado" | "baja";

type Hecho = { estado: EstadoEventoConsentimiento; ocurridoEn: Date };

export function consentimientoVigente(hechos: readonly Hecho[], ahora: Date): EstadoConsentimiento {
  let vigente: Hecho | undefined;
  for (const hecho of hechos) {
    const instante = hecho.ocurridoEn.getTime();
    if (!Number.isFinite(instante) || instante > ahora.getTime()) continue;
    const anterior = vigente?.ocurridoEn.getTime() ?? -Infinity;
    if (instante > anterior || (instante === anterior && hecho.estado === "retirado")) vigente = hecho;
  }
  if (!vigente) return "sin_registro";
  return vigente.estado === "retirado" ? "baja" : "otorgado";
}

export type HistorialConsentimiento = {
  estado: EstadoConsentimiento;
  eventos: {
    id: string;
    estado: EstadoEventoConsentimiento;
    origen: OrigenConsentimiento;
    nota: string | null;
    ocurridoEn: string;
    registradoEn: string;
    autor: string | null;
  }[];
};
