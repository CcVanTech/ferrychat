import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  campanasQueUsan, deshacerDe, duplicarAudiencia, duplicarCampana, eliminarAudiencia, eliminarCampana, nombreCopia,
} from "@/lib/campanas/acciones";
import { estadoInicial, leerEstado, type EstadoDemo } from "@/lib/campanas/almacen";
import { AHORA_DEMO, CONTACTOS, PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { quitarSegmento } from "@/lib/campanas/migracion";
import { destinatariosDe, evaluarCampana, resumen, variablesDesconocidas } from "@/lib/campanas/motor";

const ids = (estado: EstadoDemo) => destinatariosDe(estado.campanas[0]!, estado.audiencias, CONTACTOS).map((c) => c.id);

describe("Campañas — retiro de {{segmento}} (C17, C18)", () => {
  it.each([
    ["Hola {{primer_nombre}}, mercadería para {{segmento}}.", "Hola {{primer_nombre}}, mercadería."],
    ["Revisa de {{segmento}}. Info a {{segmento}}, gracias. Oferta {{segmento}} válida.", "Revisa. Info, gracias. Oferta válida."],
    ["Texto. Para {{ segmento }} Avisos.", "Texto. Avisos."],
    ["Escala {{segmento}} hoy", "Escala hoy"],
    ["Sin marca  con dos espacios .", "Sin marca  con dos espacios ."],
  ])("%s", (antes, despues) => {
    expect(quitarSegmento(antes)).toBe(despues);
    expect(quitarSegmento(despues)).toBe(despues);
  });

  it("migra los mensajes guardados antes de validar, avisa y no reescribe el historial", () => {
    const base = estadoInicial();
    const resultado = { contactoId: "c01", nombre: "Ana", estado: "texto_libre" as const, motivo: null, texto: "para {{segmento}}" };
    const guardado = JSON.stringify({
      ...base,
      campanas: [{ ...base.campanas[0]!, mensaje: "Novedades para {{segmento}}." }],
      historial: [{ id: "s", campanaId: "cmp_demo", nombreCampana: "n", fecha: AHORA_DEMO, resultados: [resultado] }],
    });
    const leido = leerEstado(guardado);
    expect(leido).toMatchObject({ migrado: true, descartado: false });
    expect(leido.estado.campanas[0]!.mensaje).toBe("Novedades.");
    expect(leido.estado.historial[0]!.resultados[0]!.texto).toBe("para {{segmento}}");
    expect(leerEstado(JSON.stringify(leido.estado)).migrado).toBe(false);
  });

  it("los ejemplos ya no la usan y escrita a mano es una variable desconocida", () => {
    expect(JSON.stringify({ estado: estadoInicial(), PLANTILLAS })).not.toContain("segmento");
    expect(variablesDesconocidas("Hola {{segmento}}")).toEqual(["segmento"]);
  });

  it("«segmento» no aparece en la interfaz", () => {
    for (const archivo of readdirSync("src/components/campanas")) {
      expect(readFileSync(`src/components/campanas/${archivo}`, "utf8"), archivo).not.toMatch(/segmento/i);
    }
  });
});

describe("Campañas — cifras de la campaña inicial (C14)", () => {
  it("5 de 8: 2 tu mensaje, 3 plantilla y 3 no reciben", () => {
    const { campanas, audiencias } = estadoInicial();
    const r = resumen(evaluarCampana(CONTACTOS, { campana: campanas[0]!, audiencias, plantillas: PLANTILLAS, ahora: AHORA_DEMO }));
    expect(r).toEqual({ total: 8, textoLibre: 2, plantilla: 3, excluidos: 3 });
  });
});

describe("Campañas — copias, eliminación y Deshacer (C15, C16, C27)", () => {
  it("usa el primer sufijo libre sin pasarse del largo", () => {
    expect(nombreCopia("A", ["A"], 80)).toBe("A (copia)");
    expect(nombreCopia("A", ["A", "A (copia)", "a (COPIA 2)"], 80)).toBe("A (copia 3)");
    expect(nombreCopia("x".repeat(80), [], 80)).toHaveLength(80);
  });

  it("las copias son independientes", () => {
    const base = estadoInicial();
    const conCampana = duplicarCampana(base, "cmp_demo", "cmp_2");
    conCampana.campanas[1]!.audienciaIds.push("otra");
    expect(base.campanas[0]!.audienciaIds).not.toContain("otra");
    const conAudiencia = duplicarAudiencia(base, "aud_mayoristas", "aud_2");
    expect(conAudiencia.audiencias.at(-1)).toMatchObject({ nombre: "Mayoristas (copia)", contactoIds: base.audiencias[0]!.contactoIds });
  });

  it("eliminar una audiencia saca solo a quien entraba por ella; los agregados a mano se quedan", () => {
    const base = estadoInicial();
    base.campanas = [{ ...base.campanas[0]!, agregadosIds: ["c02"] }];
    expect(campanasQueUsan(base.campanas, "aud_mayoristas")).toHaveLength(1);
    const despues = eliminarAudiencia(base, "aud_mayoristas");
    expect(ids(despues)).toEqual(["c01", "c02", "c05", "c07", "c09", "c11"]);
    expect(deshacerDe(base, despues)(despues)).toEqual(base);
  });

  it("Deshacer repone la campaña en su sitio y no toca el historial", () => {
    const base = duplicarCampana(estadoInicial(), "cmp_demo", "cmp_2");
    base.historial = [{ id: "s", campanaId: "cmp_demo", nombreCampana: "n", fecha: AHORA_DEMO, resultados: [] }];
    const despues = eliminarCampana(base, "cmp_demo");
    expect(despues.historial).toBe(base.historial);
    expect(deshacerDe(base, despues)(despues)).toEqual(base);
  });
});
