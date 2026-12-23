import { describe, expect, it } from "vitest";
import {
  textoEventoEtapa,
  textoTraspaso,
  textoVuelta,
} from "@/lib/eventos-hilo";

/**
 * 2.2 — Con el módulo de agente de IA no activado, los eventos históricos del
 * hilo conservan su significado sin referencias a IA; los mensajes no se tocan.
 */
describe("eventos del hilo sin módulo de IA", () => {
  it("traspaso neutro con lo útil para una persona", () => {
    expect(textoTraspaso("cliente", false)).toBe("El cliente pidió una persona");
    expect(textoTraspaso("manual_reply", false)).toBe("Respondió una persona del equipo");
    expect(textoTraspaso("error", false)).toBe("La conversación pasó a una persona");
    expect(textoTraspaso(null, false)).not.toMatch(/\bIA\b/);
  });

  it("la vuelta no menciona IA", () => {
    expect(textoVuelta("sin_equipo", 24, false)).toBe("La conversación se reabrió");
    expect(textoVuelta("pausa_vencida", null, false)).not.toMatch(/\bIA\b/);
  });

  it("una etapa movida por el bot no dice «por el agente» cuando el módulo está apagado", () => {
    const e = {
      fromStageName: "Nuevo",
      toStageName: "Interesado",
      lossReason: null,
      source: "bot" as const,
      actorNombre: null,
    };
    expect(textoEventoEtapa(e, false)).toBe("Pasó a Interesado");
    expect(textoEventoEtapa(e)).toBe("Pasó a Interesado · por el agente");
  });

  it("cuando el módulo está activado los textos de siempre no cambian", () => {
    expect(textoTraspaso("cliente")).toBe("La IA se pausó: el cliente pidió un humano");
    expect(textoVuelta("sin_equipo", 24)).toBe("La IA volvió a atender (24 h sin respuesta del equipo)");
  });
});
