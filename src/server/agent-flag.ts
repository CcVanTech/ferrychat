/**
 * Todo lo del agente/IA en la interfaz va detrás de `AGENTE` (apagado por
 * defecto): se ofrecerá más adelante. El código sigue; solo se oculta.
 */
export function agentEnabled(): boolean {
  return ["on", "1", "true", "si", "sí", "yes"].includes((process.env.AGENTE ?? "").trim().toLowerCase());
}

/** Oculta menús y bloques marcados con `data-ia` cuando la bandera está apagada. */
export const CSS_SIN_AGENTE =
  '[data-ia],a[href="/agent"],a[href="/lab"],a[href="/onboarding"],a[href="/settings/ai"]{display:none!important}';
