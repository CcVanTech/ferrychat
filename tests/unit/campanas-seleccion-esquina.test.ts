import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUDIENCIAS_INICIALES, CAMPANA_INICIAL, CONTACTOS } from "@/lib/campanas/datos-ficticios";
import { coincideContacto, desmarcarVisibles, marcarVisibles } from "@/lib/campanas/marcas";
import { destinatariosDe } from "@/lib/campanas/motor";
import { alternarMiembro, origenDe, quitarContactos, seleccionarContactos, textoOrigen } from "@/lib/campanas/seleccion";

const ana = CONTACTOS[0]!;
const fuente = (nombre: string) => readFileSync(`src/components/campanas/${nombre}`, "utf8");
const origen = (campana: typeof CAMPANA_INICIAL, id: string) => textoOrigen(origenDe(campana, id, AUDIENCIAS_INICIALES));

describe("Campañas — búsqueda y marcas transitorias", () => {
  it("busca por nombre y ciudad sin tildes y por teléfono con o sin espacios", () => {
    for (const q of ["ana demo", "GUAYAQUIL", "000 0001", "0000001", "+593 00"]) expect(coincideContacto(ana, q), q).toBe(true);
    expect(coincideContacto(CONTACTOS[6]!, "saenz")).toBe(true);
    for (const q of ["quito", "0099", "demo 0001"]) expect(coincideContacto(ana, q), q).toBe(false);
  });

  it("marcar y desmarcar filtrados respeta lo marcado que no se ve", () => {
    expect(marcarVisibles(["c12"], ["c01", "c02"])).toEqual(["c12", "c01", "c02"]);
    expect(marcarVisibles(["c01"], ["c01"])).toEqual(["c01"]);
    expect(desmarcarVisibles(["c12", "c01"], ["c01", "c02"])).toEqual(["c12"]);
  });

  it("dice el origen: por audiencias, agregado a mano o fuera", () => {
    expect(origen(CAMPANA_INICIAL, "c01")).toBe("Por Mayoristas y Guayaquil");
    const conLuis = seleccionarContactos(CAMPANA_INICIAL, ["c12"], AUDIENCIAS_INICIALES);
    expect(origen(conLuis, "c12")).toBe("La agregaste tú");
    const sinAna = quitarContactos(conLuis, ["c01"], AUDIENCIAS_INICIALES);
    expect(origenDe(sinAna, "c01", AUDIENCIAS_INICIALES).tipo).toBe("fuera");
    expect(origen(CAMPANA_INICIAL, "c12")).toBe("Inactivos 90 días");
  });

  it("«Sus audiencias» cambia solo la audiencia elegida y no toca la campaña", () => {
    const antes = JSON.stringify(CAMPANA_INICIAL);
    const nuevas = alternarMiembro(AUDIENCIAS_INICIALES, "aud_mayoristas", "c12");
    expect(nuevas[0]!.contactoIds).toContain("c12");
    for (const i of [1, 2, 3]) expect(nuevas[i]).toBe(AUDIENCIAS_INICIALES[i]);
    expect(destinatariosDe(CAMPANA_INICIAL, nuevas, CONTACTOS).map((c) => c.id)).toContain("c12");
    expect(alternarMiembro(nuevas, "aud_mayoristas", "c12")).toEqual(AUDIENCIAS_INICIALES);
    expect(JSON.stringify(CAMPANA_INICIAL)).toBe(antes);
  });
});

describe("Campañas — usa los componentes comunes de selección derecha", () => {
  it("casilla, clic, barra de lote y Escape salen de los comunes", () => {
    for (const viejo of ["seleccion-en-tarjeta.tsx", "barra-marcas.tsx", "segmentos-contacto.tsx"]) {
      expect(existsSync(`src/components/campanas/${viejo}`), viejo).toBe(false);
    }
    expect(fuente("tarjeta-contacto.tsx")).toContain("<SeleccionEnEsquina");
    expect(fuente("tarjeta-contacto.tsx")).toContain('from "@/components/lista/clic-cuerpo"');
    expect(fuente("franja-seleccion.tsx")).toContain('from "@/components/lista/barra-de-lote"');
    expect(fuente("use-seleccion.ts")).toContain('from "@/components/lista/use-escape-sin-foco"');
  });

  it("marcar no escribe la campaña ni los miembros", () => {
    expect(fuente("paso-a-quien.tsx")).toContain("onAlternar={() => { alternar(c.id); onVer(c.id, false); }}");
    expect(fuente("audiencias.tsx")).toContain("onAlternar={() => alternar(c.id)}");
  });

  it("Escape respeta diálogos, campos y menús", () => {
    expect(fuente("use-seleccion.ts")).toContain('[aria-modal="true"]');
    expect(fuente("use-seleccion.ts")).toContain('input:not([type="checkbox"]), select, textarea, [role="menu"]');
  });
});
