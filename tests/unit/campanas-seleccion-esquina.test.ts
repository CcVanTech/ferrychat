import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUDIENCIAS_INICIALES, CAMPANA_INICIAL, CONTACTOS } from "@/lib/campanas/datos-ficticios";
import { coincideContacto, desmarcarVisibles, marcarVisibles } from "@/lib/campanas/marcas";
import { destinatariosDe } from "@/lib/campanas/motor";
import { asignarSegmentos, inclusionDe, quitarContactos, seleccionarContactos } from "@/lib/campanas/seleccion";

const ana = CONTACTOS[0]!;
const fuente = (nombre: string) => readFileSync(`src/components/campanas/${nombre}.tsx`, "utf8");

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

  it("distingue pertenecer por segmento, añadido a mano, quitado y fuera", () => {
    expect(inclusionDe(CAMPANA_INICIAL, "c01", AUDIENCIAS_INICIALES)).toEqual({ tipo: "segmento", nombres: ["Mayoristas", "Guayaquil"] });
    const conLuis = seleccionarContactos(CAMPANA_INICIAL, ["c12"], AUDIENCIAS_INICIALES);
    expect(inclusionDe(conLuis, "c12", AUDIENCIAS_INICIALES).tipo).toBe("a_mano");
    expect(inclusionDe(quitarContactos(conLuis, ["c01"], AUDIENCIAS_INICIALES), "c01", AUDIENCIAS_INICIALES).tipo).toBe("quitado");
    expect(inclusionDe(CAMPANA_INICIAL, "c12", AUDIENCIAS_INICIALES).tipo).toBe("fuera");
  });

  it("editar los segmentos admite varios, no toca la campaña ni las audiencias sin cambio", () => {
    const antes = JSON.stringify(CAMPANA_INICIAL);
    const nuevas = asignarSegmentos(AUDIENCIAS_INICIALES, "c12", ["aud_mayoristas", "aud_guayaquil", "aud_inactivos"]);
    expect(nuevas.filter((a) => a.contactoIds.includes("c12"))).toHaveLength(3);
    expect(nuevas[1]).toBe(AUDIENCIAS_INICIALES[1]);
    expect(nuevas[2]).toBe(AUDIENCIAS_INICIALES[2]);
    expect(destinatariosDe(CAMPANA_INICIAL, nuevas, CONTACTOS).map((c) => c.id)).toContain("c12");
    expect(JSON.stringify(CAMPANA_INICIAL)).toBe(antes);
  });
});

describe("Campañas — usa los componentes comunes de selección derecha", () => {
  it("ya no hay adaptador provisional: casilla y clic salen de los comunes", () => {
    expect(existsSync("src/components/campanas/seleccion-en-tarjeta.tsx")).toBe(false);
    expect(fuente("tarjeta-contacto")).toContain('from "@/components/ui/casilla"');
    expect(fuente("tarjeta-contacto")).toContain("<SeleccionEnEsquina");
    expect(fuente("tarjeta-contacto")).toContain('from "@/components/lista/clic-cuerpo"');
    expect(fuente("tarjeta-contacto")).not.toContain("SeleccionDeTarjeta");
    for (const archivo of ["editor-campana", "audiencias"]) {
      expect(fuente(archivo)).toContain('from "@/components/lista/use-escape-sin-foco"');
      expect(fuente(archivo)).not.toContain("seleccion-en-tarjeta");
    }
  });

  it("marcar no escribe la campaña ni los miembros", () => {
    expect(fuente("editor-campana")).toContain("onAlternar={() => setMarcados((m) => alternarValor(m, contacto.id))}");
    expect(fuente("audiencias")).toContain("onAlternar={() => setMarcados((m) => alternarValor(m, c.id))}");
  });

  it("Escape respeta diálogos, campos y menús", () => {
    const comun = readFileSync("src/components/lista/use-escape-sin-foco.ts", "utf8");
    expect(comun).toContain('[aria-modal="true"]');
    for (const archivo of ["editor-campana", "audiencias"]) {
      const code = fuente(archivo);
      expect(code).toContain('[aria-modal="true"]');
      expect(code).toContain('input:not([type="checkbox"]), select, textarea, [role="menu"]');
    }
  });
});
