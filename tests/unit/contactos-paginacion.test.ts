import { describe, expect, it } from "vitest";
import {
  CONTACTOS_POR_PAGINA,
  chipsDeFiltrosContactos,
  consultaDirectorioApi,
  contarFiltrosContactos,
  escribirEstadoDirectorio,
  leerEstadoDirectorio,
  limpiarFiltrosContactos,
  paginaDeContactos,
  parsearListaPrioridades,
  quitarFiltroContacto,
  type FiltrosContactos,
} from "@/lib/contactos-paginacion";
import {
  CLAVE_VISTA_CONTACTOS, guardarVistaContactosEn, leerVistaContactosEn,
} from "@/lib/contactos-vista";

function memoria() {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  };
}

describe("119 — URL y filtros del directorio de contactos", () => {
  it("lee y escribe una URL estable; solo guarda lo distinto del defecto", () => {
    const url = "?q= Ana &stage=Cliente&priority=baja,alta,alta&conSaldo=1&archived=true&page=3";
    const estado = leerEstadoDirectorio(url);
    expect(estado).toEqual({
      q: "Ana",
      stage: "Cliente",
      priority: ["alta", "baja"],
      conSaldo: true,
      incluirArchivados: true,
      pagina: 3,
    });
    expect(escribirEstadoDirectorio(estado)).toBe("q=Ana&stage=Cliente&priority=alta%2Cbaja&conSaldo=true&archived=true&page=3");
    expect(escribirEstadoDirectorio(leerEstadoDirectorio(""))).toBe("");
  });

  it("tolera basura en la URL sin romper: valores inválidos caen a su defecto", () => {
    const estado = leerEstadoDirectorio("?page=cero&priority=alta,rara&conSaldo=quizas");
    expect(estado).toEqual({
      q: "", stage: "", priority: ["alta"], conSaldo: false, incluirArchivados: false, pagina: 1,
    });
    expect(parsearListaPrioridades(null)).toEqual([]);
    expect(parsearListaPrioridades("ninguna,alta")).toEqual(["alta", "ninguna"]);
  });

  it("la consulta de la API no lleva página ni vista y normaliza prioridades", () => {
    const filtros: FiltrosContactos = {
      q: "  Ana ", stage: "", priority: ["baja", "alta"], conSaldo: false, incluirArchivados: false,
    };
    expect(consultaDirectorioApi(filtros)).toBe("q=Ana&priority=alta%2Cbaja");
  });

  it("chips activos, quitarlos y limpiar", () => {
    const filtros: FiltrosContactos = {
      q: "Ana", stage: "Cliente", priority: ["alta", "ninguna"], conSaldo: true, incluirArchivados: true,
    };
    const chips = chipsDeFiltrosContactos(filtros);
    expect(chips.map((c) => c.texto)).toEqual([
      "Etapa: Cliente", "Prioridad: Alta", "Prioridad: Sin prioridad", "Con saldo", "Incluir archivados",
    ]);
    expect(contarFiltrosContactos(filtros)).toBe(5);
    expect(quitarFiltroContacto(filtros, "priority:alta").priority).toEqual(["ninguna"]);
    expect(quitarFiltroContacto(filtros, "stage").stage).toBe("");
    expect(quitarFiltroContacto(filtros, "conSaldo").conSaldo).toBe(false);
    expect(quitarFiltroContacto(filtros, "archived").incluirArchivados).toBe(false);
    expect(limpiarFiltrosContactos()).toEqual({ q: "", stage: "", priority: [], conSaldo: false, incluirArchivados: false });
  });
});

describe("119 — páginas del directorio", () => {
  it("25 por página, con rango visible y última página si se pasa", () => {
    expect(CONTACTOS_POR_PAGINA).toBe(25);
    expect(paginaDeContactos(1, 450)).toEqual({ pagina: 1, paginas: 18, desde: 1, hasta: 25 });
    expect(paginaDeContactos(18, 450)).toEqual({ pagina: 18, paginas: 18, desde: 426, hasta: 450 });
    expect(paginaDeContactos(99, 450)).toEqual({ pagina: 18, paginas: 18, desde: 426, hasta: 450 });
    expect(paginaDeContactos(1, 0)).toEqual({ pagina: 1, paginas: 1, desde: 0, hasta: 0 });
  });
});

describe("119 — vista de contactos en el navegador", () => {
  it("por defecto tabla; recuerda tarjetas y tolera valores rotos o almacenamiento caído", () => {
    const a = memoria();
    expect(leerVistaContactosEn(a)).toBe("tabla");
    guardarVistaContactosEn(a, "tarjetas");
    expect(a.datos.get(CLAVE_VISTA_CONTACTOS)).toBe("tarjetas");
    expect(leerVistaContactosEn(a)).toBe("tarjetas");
    a.setItem(CLAVE_VISTA_CONTACTOS, "lista");
    expect(leerVistaContactosEn(a)).toBe("tabla");
    const roto = {
      getItem: () => { throw new Error("privado"); },
      setItem: () => { throw new Error("privado"); },
    };
    expect(leerVistaContactosEn(roto)).toBe("tabla");
    expect(() => guardarVistaContactosEn(roto, "tarjetas")).not.toThrow();
  });
});
