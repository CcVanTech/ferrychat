import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import PaginaDemoCampanas from "@/app/demo/campanas/page";
import { estadoInicial, leerEstado } from "@/lib/campanas/almacen";
import { AHORA_DEMO, AUDIENCIAS_INICIALES, CAMPANA_INICIAL, CONTACTOS, PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import {
  contactosConHistorial,
  destinatariosDe,
  evaluarCampana,
  evaluarDestinatario,
  personalizar,
  problemasDeCampana,
  variablesDesconocidas,
} from "@/lib/campanas/motor";
import { alternarAudiencia, quitarContactos, seleccionarContactos } from "@/lib/campanas/seleccion";

const contexto = { campana: CAMPANA_INICIAL, audiencias: AUDIENCIAS_INICIALES, plantillas: PLANTILLAS, ahora: AHORA_DEMO };
const contacto = (id: string) => CONTACTOS.find((c) => c.id === id)!;
const idsDe = (campana: typeof CAMPANA_INICIAL) => destinatariosDe(campana, AUDIENCIAS_INICIALES, CONTACTOS).map((c) => c.id);

describe("Campañas simuladas — destinatarios (C01, C14)", () => {
  it("quien está en dos audiencias aparece una sola vez", () => {
    const ids = idsDe(CAMPANA_INICIAL);
    expect(ids).toContain("c01");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("seleccionar y quitar a mano no duplica y el quitado prevalece sobre la audiencia", () => {
    const sinAna = quitarContactos(CAMPANA_INICIAL, ["c01"], AUDIENCIAS_INICIALES);
    expect(idsDe(sinAna)).not.toContain("c01");
    const otraVez = seleccionarContactos(sinAna, ["c01", "c01", "c12"], AUDIENCIAS_INICIALES);
    expect(idsDe(otraVez).filter((id) => id === "c01")).toHaveLength(1);
    expect(otraVez.agregadosIds).toEqual(["c12"]);
    expect(seleccionarContactos(otraVez, ["c12"], AUDIENCIAS_INICIALES).agregadosIds).toEqual(["c12"]);
  });

  it("volver a marcar una audiencia recupera a sus miembros quitados", () => {
    const mayoristas = AUDIENCIAS_INICIALES[0]!;
    const quitado = quitarContactos(CAMPANA_INICIAL, ["c02"], AUDIENCIAS_INICIALES);
    const ida = alternarAudiencia(quitado, mayoristas);
    expect(idsDe(ida)).not.toContain("c02");
    expect(idsDe(alternarAudiencia(ida, mayoristas))).toContain("c02");
  });
});

describe("Campañas simuladas — reglas (C02, C12, C13)", () => {
  it.each([
    ["c05", "baja"],
    ["c04", "sin_consentimiento"],
    ["c03", "frecuencia"],
  ] as const)("excluye a %s por %s sin generar texto", (id, motivo) => {
    expect(evaluarDestinatario(contacto(id), contexto)).toMatchObject({ estado: "excluido", motivo, texto: null });
  });

  it("dentro de 24 h usa el texto libre; justo a las 24 h o sin entrante, la plantilla", () => {
    expect(evaluarDestinatario(contacto("c09"), contexto).estado).toBe("texto_libre");
    expect(evaluarDestinatario(contacto("c11"), contexto).estado).toBe("plantilla");
    expect(evaluarDestinatario(contacto("c07"), contexto).estado).toBe("plantilla");
  });

  it("con «omitir», fuera de ventana queda excluido", () => {
    const campana = { ...CAMPANA_INICIAL, fueraDeVentana: "omitir" as const };
    expect(evaluarDestinatario(contacto("c07"), { ...contexto, campana })).toMatchObject({ estado: "excluido", motivo: "fuera_de_ventana" });
  });

  it("sustituye las cuatro variables y el segmento sale de una audiencia elegida", () => {
    const campana = { ...CAMPANA_INICIAL, mensaje: "{{nombre}}|{{ primer_nombre }}|{{ciudad}}|{{segmento}}" };
    expect(evaluarDestinatario(contacto("c01"), { ...contexto, campana }).texto).toBe("Ana Demo Paredes|Ana|Guayaquil|Mayoristas");
  });

  it("si falta un dato excluye, en vez de dejar un hueco", () => {
    expect(personalizar("Envío a {{ciudad}}", { nombre: "X", primer_nombre: "X", ciudad: null, segmento: null })).toBeNull();
    const campana = { ...CAMPANA_INICIAL, plantillaId: "tpl_promo" };
    expect(evaluarDestinatario(contacto("c08"), { ...contexto, campana }).motivo).toBe("dato_faltante");
  });

  it("una variable inexistente impide simular", () => {
    const campana = { ...CAMPANA_INICIAL, mensaje: "Hola {{apellido}}" };
    expect(variablesDesconocidas(campana.mensaje)).toEqual(["apellido"]);
    const resultados = evaluarCampana(CONTACTOS, { ...contexto, campana });
    expect(problemasDeCampana(campana, resultados).join()).toContain("{{apellido}}");
  });

  it("sin destinatarios o con todos excluidos no se puede simular", () => {
    expect(problemasDeCampana(CAMPANA_INICIAL, [])).toContain("Elige al menos un destinatario.");
    const excluidos = [evaluarDestinatario(contacto("c05"), contexto)];
    expect(problemasDeCampana(CAMPANA_INICIAL, excluidos)).toContain("Todos los destinatarios quedan excluidos.");
  });

  it("las simulaciones guardadas cuentan para la frecuencia; las excluidas y las viejas no", () => {
    const resultados = evaluarCampana(CONTACTOS, contexto);
    const simulacion = { id: "s", campanaId: "c", nombreCampana: "n", fecha: AHORA_DEMO, resultados };
    const despues = contactosConHistorial(CONTACTOS, [simulacion], AHORA_DEMO);
    const veces = (id: string) => despues.find((c) => c.id === id)!.campanasUltimos30Dias;
    expect(veces("c01")).toBe(1);
    expect(veces("c05")).toBe(0);
    const vieja = contactosConHistorial(CONTACTOS, [{ ...simulacion, fecha: "2026-01-01T00:00:00.000Z" }], AHORA_DEMO);
    expect(vieja).toEqual(CONTACTOS);
  });
});

describe("Campañas simuladas — aislamiento", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lo guardado inválido se descarta y se avisa", () => {
    expect(leerEstado(null)).toEqual({ estado: estadoInicial(), descartado: false });
    expect(leerEstado("{roto").descartado).toBe(true);
    expect(leerEstado('{"campanas":1}').descartado).toBe(true);
    expect(leerEstado(JSON.stringify(estadoInicial())).descartado).toBe(false);
  });

  it("los datos no traen teléfonos asignables, correo ni identidad de canal", () => {
    expect(JSON.stringify({ CONTACTOS, AUDIENCIAS_INICIALES })).not.toMatch(/\+?\d{7,}|@|wa_identity|phone|bsuid/i);
    for (const c of CONTACTOS) expect(c.telefono).toMatch(/^\+593 00 000 00\d\d$/);
    expect(new Set(CONTACTOS.map((c) => c.telefono)).size).toBe(CONTACTOS.length);
    for (const c of CONTACTOS) expect(c.nombre).toMatch(/Demo|Ficticio/);
  });

  it("el prototipo no llama a la red, a la base ni al envío", () => {
    const archivos = [
      "src/lib/campanas",
      "src/components/campanas",
      "src/app/demo/campanas",
      "src/app/(app)/campaigns",
    ].flatMap((dir) =>
      readdirSync(join(process.cwd(), dir)).map((f) => join(process.cwd(), dir, f)),
    );
    expect(archivos.length).toBeGreaterThan(8);
    for (const archivo of archivos) {
      expect(readFileSync(archivo, "utf8"), archivo).not.toMatch(
        /\bfetch\s*\(|XMLHttpRequest|sendBeacon|EventSource|WebSocket|@\/server|@\/lib\/(db|meta|ai)\b|\/api\//,
      );
    }
  });

  it.each([
    ["false", "development"],
    ["true", "production"],
  ])("la página responde 404 con WA_MOCK_ENABLED=%s en %s", (mock, entorno) => {
    vi.stubEnv("WA_MOCK_ENABLED", mock);
    vi.stubEnv("NODE_ENV", entorno);
    expect(() => PaginaDemoCampanas()).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("con mocks y fuera de producción la página existe", () => {
    vi.stubEnv("WA_MOCK_ENABLED", "true");
    vi.stubEnv("NODE_ENV", "development");
    expect(() => PaginaDemoCampanas()).not.toThrow();
  });
});
