import { describe, expect, it } from "vitest";
import {
  CoordinadorDeLista,
  type FetchLike,
  type RespuestaHttpLike,
  type RespuestaPaginada,
} from "@/lib/lista-paginada";
import {
  consultaInventario, direccionDeOrdenLista, esOrdenDeInventario,
  INVENTARIO_LIMITE_MAXIMO, INVENTARIO_TARJETAS_POR_PAGINA,
} from "@/lib/inventario-listado";
import { FILTROS_INICIALES, type FiltrosInventario } from "@/lib/inventario-filtros";

const FILTROS: FiltrosInventario = {
  ...FILTROS_INICIALES,
  texto: "  cable  ",
  disponibilidad: ["agotado", "normal"],
  estado: "inactivos",
  iva: ["sin", "con"],
  precioMinMinor: 100,
  precioMaxMinor: 900,
  fechaReposicion: "2026-12-31",
  categorias: ["cat_b", "cat_a"],
  sinCategoria: true,
  familia: "fam_1",
};

describe("108 — consulta de Inventario normalizada", () => {
  it("ordena claves y listas para que la huella no dependa del orden de selección", () => {
    const consulta = consultaInventario({
      filtros: FILTROS,
      rangoActualizado: { desde: Date.parse("2026-12-01T06:00:00Z"), hasta: Date.parse("2026-12-02T06:00:00Z") },
      orden: "precioConIva",
      dir: "desc",
    });
    const p = new URLSearchParams(consulta);
    expect(p.get("q")).toBe("cable");
    expect(p.get("disponibilidad")).toBe("agotado,normal");
    expect(p.get("iva")).toBe("con,sin");
    expect(p.get("categorias")).toBe("cat_a,cat_b");
    expect(p.get("orden")).toBe("precioConIva");
    expect(p.get("dir")).toBe("desc");
    expect(p.get("desde")).toBe("2026-12-01T06:00:00.000Z");
    expect(p.get("hasta")).toBe("2026-12-02T06:00:00.000Z");
    expect(p.get("sinCategoria")).toBe("true");
    const otra = consultaInventario({
      filtros: { ...FILTROS, disponibilidad: ["normal", "agotado"], iva: ["con", "sin"], categorias: ["cat_a", "cat_b"] },
      rangoActualizado: { desde: Date.parse("2026-12-01T06:00:00Z"), hasta: Date.parse("2026-12-02T06:00:00Z") },
      orden: "precioConIva",
      dir: "desc",
    });
    expect(otra).toBe(consulta);
  });

  it("omite valores por defecto y respeta los tamaños de 102", () => {
    const consulta = consultaInventario({
      filtros: FILTROS_INICIALES,
      rangoActualizado: null,
      orden: "actualizado",
      dir: "desc",
    });
    expect(consulta).toBe("orden=actualizado&dir=desc");
    expect(INVENTARIO_TARJETAS_POR_PAGINA).toBe(24);
    expect(INVENTARIO_LIMITE_MAXIMO).toBe(500);
    expect(direccionDeOrdenLista("actualizado")).toBe("desc");
    expect(direccionDeOrdenLista("nombre")).toBe("asc");
    expect(esOrdenDeInventario("precioConIva")).toBe(true);
    expect(esOrdenDeInventario("no-existe")).toBe(false);
  });
});

type Articulo = { id: string };

function diferida<T>() {
  let resolver!: (valor: T) => void;
  const promesa = new Promise<T>((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

function armarFetch() {
  const llamadas: Array<{ url: string; diferida: ReturnType<typeof diferida<RespuestaHttpLike | null>> }> = [];
  const fetchFalso: FetchLike = (url) => {
    const d = diferida<RespuestaHttpLike | null>();
    llamadas.push({ url, diferida: d });
    return d.promesa;
  };
  return { llamadas, fetchFalso };
}

const ok = (cuerpo: unknown): RespuestaHttpLike => ({
  ok: true, status: 200, json: async () => cuerpo,
});

const paginaItems = (pagina: number, extra: Record<string, unknown> = {}) => ({
  items: [{ id: `p${pagina}` }] as Articulo[],
  total: 47,
  totalGeneral: 531,
  pagina,
  paginas: 2,
  desde: pagina === 1 ? 1 : 25,
  hasta: pagina === 1 ? 24 : 47,
  ref: "ref-items",
  ...extra,
});

describe("108 — coordinador reutilizado con listados que usan items", () => {
  const base = {
    clave: "inventario|orden=nombre|24",
    consulta: "orden=nombre&dir=asc",
    limite: 24,
    url: "/api/inventory",
    pagina: 1,
    version: 0,
  };

  it("valida items, conserva la ref al navegar y descarta una respuesta vieja", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Articulo>(fetchFalso, "items");
    const primera = coordinador.preparar(base);
    if (primera.tipo !== "pendiente") throw new Error("Debe pedir la página 1");
    expect(primera.url).toBe("/api/inventory?orden=nombre&dir=asc&limit=24&pagina=1");
    llamadas[0]!.diferida.resolver(ok(paginaItems(1)));
    const fin = await primera.promesa;
    expect(fin.tipo).toBe("ok");
    if (fin.tipo === "ok") {
      expect(fin.respuesta.orders).toEqual([{ id: "p1" }]);
      expect(fin.respuesta.totalGeneral).toBe(531);
    }

    const segunda = coordinador.preparar({ ...base, pagina: 2 });
    if (segunda.tipo !== "pendiente") throw new Error("Debe pedir la página 2");
    expect(segunda.url).toContain("ref=ref-items");
    // Volver a la página 1 servida reutiliza sin red e invalida la página 2 en vuelo.
    const vuelta = coordinador.preparar({ ...base, pagina: 1 });
    expect(vuelta.tipo).toBe("reusar");
    llamadas[1]!.diferida.resolver(ok(paginaItems(2, { total: 999, totalGeneral: 9999 })));
    expect(await segunda.promesa).toEqual({ tipo: "descartada" });
    expect(llamadas).toHaveLength(2);
  });

  it("referencia vencida limpia el corte y el siguiente intento abre una nueva sin ref", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Articulo>(fetchFalso, "items");
    const primera = coordinador.preparar(base);
    if (primera.tipo !== "pendiente") throw new Error("Debe pedir la página 1");
    llamadas[0]!.diferida.resolver(ok(paginaItems(1)));
    await primera.promesa;

    const segunda = coordinador.preparar({ ...base, pagina: 2 });
    if (segunda.tipo !== "pendiente") throw new Error("Debe pedir la página 2");
    llamadas[1]!.diferida.resolver({ ok: false, status: 410, json: async () => ({ error: { code: "referencia_vencida" } }) });
    expect(await segunda.promesa).toEqual({ tipo: "referencia" });
    expect(coordinador.referenciaActual()).toBeNull();

    const nueva = coordinador.preparar({ ...base, pagina: 1, version: 1 });
    if (nueva.tipo !== "pendiente") throw new Error("Debe pedir una referencia nueva");
    expect(nueva.url).not.toContain("ref=");
    llamadas[2]!.diferida.resolver(ok(paginaItems(1, { ref: "ref-nueva" })));
    const fin = await nueva.promesa;
    expect(fin.tipo).toBe("ok");
    if (fin.tipo === "ok") expect((fin.respuesta as RespuestaPaginada<Articulo>).ref).toBe("ref-nueva");
  });
});
