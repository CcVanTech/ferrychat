import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { GET as listarInventario } from "@/app/api/inventory/route";
import { crearReferencia, huellaDeConsulta } from "@/lib/pedidos-paginacion";
import { contarFacetas } from "@/lib/inventario-filtros";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/** 108 — Inventario paginado en servidor: >500, filtros/facetas, orden, corte, aislamiento y legado. */

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedException: class UnauthorizedException extends Error {},
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, usuario } = usarPostgresDePedidos();
let organizationId: string;
let organizationB: string;
let userId: string;

const req = (endpoint: string) => new Request(`http://localhost/api/${endpoint}`);

type ArticuloRespuesta = {
  id: string; sku: string; name: string; priceMinor: number; stock: number;
  active: boolean; categoryId: string | null; familyId: string | null;
  updatedAt: string; category: { id: string; name: string } | null; promoCodes: string[];
};

type Pagina = {
  items: ArticuloRespuesta[];
  total: number; totalGeneral: number; pagina: number; paginas: number;
  desde: number; hasta: number; ref: string;
  facetas: {
    disponibilidad: Record<"normal" | "bajo" | "agotado", number>;
    estado: Record<"activos" | "inactivos" | "todos", number>;
    iva: Record<"1500" | "800" | "500" | "0" | "sin" | "otro", number>;
    categoria: Record<string, number>;
    sinCategoria: number;
  };
};

async function json<T>(respuesta: Response, status = 200): Promise<T> {
  const cuerpo = await respuesta.json();
  expect(respuesta.status, JSON.stringify(cuerpo)).toBe(status);
  return cuerpo as T;
}

const BASE = Date.parse("2026-01-01T12:00:00Z");

function articuloIndice(i: number, organizationId: string, extra: Partial<typeof schema.inventoryItem.$inferInsert> = {}) {
  const base = {
    id: `it_${organizationId}_${String(i).padStart(5, "0")}`,
    organizationId,
    sku: `SKU-${String(i).padStart(5, "0")}`,
    name: i === 0 || i === 1 || i === 2 ? "Artículo Empate" : `Artículo ${String(i).padStart(5, "0")}`,
    unit: "pieza",
    priceMinor: 1000 + (i % 50) * 100,
    taxRateBps: i % 4 === 0 ? null : i % 4 === 1 ? 0 : 1600,
    stock: i % 5 === 0 ? 0 : i % 5 === 1 ? 2 : 10 + i,
    minimumStock: i % 5 === 1 ? 2 : 5,
    active: i % 7 !== 0,
    categoryId: null as string | null,
    familyId: null as string | null,
    restockDate: i % 11 === 0 ? "2026-12-31" : null as string | null,
    createdAt: new Date(BASE + i * 1000),
    updatedAt: new Date(BASE + i * 60_000),
  };
  return { ...base, ...extra };
}

beforeEach(async () => {
  organizationId = await organizacion();
  organizationB = await organizacion();
  userId = await usuario();
  vi.mocked(requireSession).mockResolvedValue({ organizationId, userId, role: "owner" });
});

describe("108 — Inventario paginado", () => {
  it("recorre 531 artículos con ref, orden estable, filtros/facetas, orden de columnas, inserción y referencias", async () => {
    const total = 531;
    await db().insert(schema.inventoryCategory).values([
      { id: "cat_a", organizationId, name: "Categoría A", nameKey: "categoria a", position: 0, active: true },
      { id: "cat_b", organizationId, name: "Categoría B", nameKey: "categoria b", position: 1, active: true },
    ]);
    await db().insert(schema.inventoryFamily).values([
      { id: "fam_root", organizationId, name: "Raíz", nameKey: "raiz", parentId: null },
      { id: "fam_child", organizationId, name: "Hija", nameKey: "hija", parentId: "fam_root" },
    ]);
    const filas = Array.from({ length: total }, (_, i) => articuloIndice(i, organizationId, {
      ...(i === 520 ? { name: "Cable Árbol fuera del bloque", sku: "CABLE-520" } : {}),
      categoryId: i % 3 === 0 ? "cat_a" : i % 3 === 1 ? "cat_b" : null,
      familyId: i % 4 === 0 ? "fam_child" : i % 4 === 1 ? "fam_root" : null,
    }));
    // Los tres primeros empatan en nombre: el id desempata sin perder filas.
    await db().insert(schema.inventoryItem).values(filas);
    // Artículos de otra organización: nunca entran en total ni en filas.
    await db().insert(schema.inventoryItem).values(
      Array.from({ length: 5 }, (_, i) => articuloIndice(i, organizationB))
    );

    const porId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const esperado = [...filas].sort((a, b) => {
      const na = (a.name ?? "").toLowerCase();
      const nb = (b.name ?? "").toLowerCase();
      return na < nb ? -1 : na > nb ? 1 : porId(a, b);
    }).map((f) => f.id);

    let ref: string | null = null;
    const vistos: string[] = [];
    let pagina = 1;
    for (;;) {
      const params = new URLSearchParams({ pagina: String(pagina), limit: "24" });
      if (ref) params.set("ref", ref);
      const cuerpo = await json<Pagina>(await listarInventario(req(`inventory?${params}`)));
      expect(cuerpo.total).toBe(total);
      expect(cuerpo.totalGeneral).toBe(total);
      expect(cuerpo.paginas).toBe(Math.ceil(total / 24));
      expect(cuerpo.desde).toBe((pagina - 1) * 24 + 1);
      expect(cuerpo.hasta).toBe(Math.min(pagina * 24, total));
      expect(cuerpo.ref).toBeTruthy();
      ref = cuerpo.ref;
      vistos.push(...cuerpo.items.map((i) => i.id));
      if (cuerpo.pagina === cuerpo.paginas) {
        expect(cuerpo.items).toHaveLength(total - (cuerpo.paginas - 1) * 24);
        break;
      }
      pagina++;
    }
    expect(vistos).toEqual(esperado);
    expect(new Set(vistos).size).toBe(total);

    // Página fuera de rango: sirve la última; cero filas mantiene total general.
    const ultima = await json<Pagina>(await listarInventario(req("inventory?pagina=999&limit=24")));
    expect(ultima.pagina).toBe(23);
    expect(ultima.items.map((i) => i.id)).toEqual(esperado.slice(-3));

    // Búsqueda sin acentos y fuera del primer bloque.
    const busqueda = await json<Pagina>(await listarInventario(req("inventory?pagina=1&limit=24&q=arbol")));
    expect(busqueda.total).toBe(1);
    expect(busqueda.totalGeneral).toBe(total);
    expect(busqueda.items.map((i) => i.id)).toEqual([filas[520]!.id]);
    expect(busqueda.items[0]!.category?.name).toBe("Categoría B");

    const vacia = await json<Pagina>(await listarInventario(req("inventory?pagina=1&limit=24&q=zzz-no-existe")));
    expect(vacia).toMatchObject({ items: [], total: 0, totalGeneral: total, pagina: 1, paginas: 1, desde: 0, hasta: 0 });

    // Filtros combinados en SQL: el total filtrado y las facetas respetan los demás filtros.
    const paramsFiltro = new URLSearchParams({
      pagina: "1", limit: "25", disponibilidad: "agotado,bajo", estado: "activos",
      iva: "sin,0,otro", precioMin: "2000", precioMax: "5000", categorias: "cat_a", sinCategoria: "true",
    });
    const filtrado = await json<Pagina>(await listarInventario(req(`inventory?${paramsFiltro}`)));
    const enMemoria = filas.filter((f) => {
      const estado = (f.stock ?? 0) <= 0 ? "agotado" : (f.stock ?? 0) <= (f.minimumStock ?? 0) ? "bajo" : "normal";
      return (estado === "agotado" || estado === "bajo") && f.active &&
        ((f.priceMinor ?? 0) >= 2000 && (f.priceMinor ?? 0) <= 5000) &&
        (f.categoryId === "cat_a" || f.categoryId === null);
    });
    expect(filtrado.total).toBe(enMemoria.length);
    expect(filtrado.totalGeneral).toBe(total);
    expect(filtrado.items.every((i) => i.active && (i.stock <= 0 || i.stock <= 5))).toBe(true);

    // Paridad de facetas con la implementación pura de la pantalla.
    const filtrosPantalla = {
      texto: "", disponibilidad: ["agotado", "bajo"] as const, estado: "activos" as const,
      iva: [] as const, precioMinMinor: 2000, precioMaxMinor: 5000,
      fecha: { tipo: "todas" as const }, fechaReposicion: null, categorias: ["cat_a"],
      sinCategoria: true, familia: "", perdida: false,
    };
    const facetasEsperadas = contarFacetas(
      filas.map((f) => ({
        name: f.name ?? "", sku: f.sku ?? "", stock: f.stock ?? 0, minimumStock: f.minimumStock ?? 0,
        active: f.active ?? true, priceMinor: f.priceMinor ?? 0, taxRateBps: f.taxRateBps ?? null,
        updatedAt: (f.updatedAt as Date).toISOString(), restockDate: f.restockDate ?? null,
        categoryId: f.categoryId ?? null, familyId: f.familyId ?? null,
      })),
      filtrosPantalla, new Date()
    );
    expect(filtrado.facetas.disponibilidad).toEqual(facetasEsperadas.disponibilidad);
    expect(filtrado.facetas.estado).toEqual(facetasEsperadas.estado);
    expect(filtrado.facetas.iva).toEqual(facetasEsperadas.iva);
    expect(filtrado.facetas.categoria["cat_a"] ?? 0).toBe(facetasEsperadas.categoria["cat_a"] ?? 0);
    expect(filtrado.facetas.sinCategoria).toBe(facetasEsperadas.sinCategoria);

    // 128 — Sin definir, 0 % explícito y otra tarifa son distintos también en SQL.
    for (const [iva, tarifa] of [["sin", null], ["0", 0], ["otro", 1600], ["1500", -1]] as const) {
      const soloIva = await json<Pagina>(await listarInventario(req(`inventory?pagina=1&limit=1&iva=${iva}`)));
      expect(soloIva.total, iva).toBe(filas.filter((f) => f.taxRateBps === tarifa).length);
    }

    // Filtros de fecha (sobre updated_at), reposición y rama de familia.
    const rango = new URLSearchParams({
      pagina: "1", limit: "25", desde: new Date(BASE + 100 * 60_000).toISOString(),
      hasta: new Date(BASE + 200 * 60_000).toISOString(), reposicion: "2026-12-31",
    });
    const porFecha = await json<Pagina>(await listarInventario(req(`inventory?${rango}`)));
    const esperadosFecha = filas.filter((f) => {
      const t = (f.updatedAt as Date).getTime();
      return t >= BASE + 100 * 60_000 && t < BASE + 200 * 60_000 && f.restockDate === "2026-12-31";
    });
    expect(porFecha.total).toBe(esperadosFecha.length);
    expect(porFecha.items.every((i) => i.name && i.id)).toBe(true);

    const porFamilia = await json<Pagina>(await listarInventario(req("inventory?pagina=1&limit=25&familia=fam_root")));
    const esperadosFamilia = filas.filter((f) => f.familyId === "fam_root" || f.familyId === "fam_child");
    expect(porFamilia.total).toBe(esperadosFamilia.length);
    expect(porFamilia.items.every((i) => i.familyId === "fam_root" || i.familyId === "fam_child")).toBe(true);

    // Orden elegido en servidor entre páginas: existencia ascendente con desempate por nombre e id.
    const ordenados = [...filas].sort((a, b) => {
      const sa = a.stock ?? 0; const sb = b.stock ?? 0;
      if (sa !== sb) return sa - sb;
      const na = (a.name ?? "").toLowerCase(); const nb = (b.name ?? "").toLowerCase();
      if (na !== nb) return na < nb ? -1 : 1;
      return porId(a, b);
    }).map((f) => f.id);
    const paginaExistencia = await json<Pagina>(
      await listarInventario(req("inventory?pagina=1&limit=25&orden=existencia&dir=asc"))
    );
    expect(paginaExistencia.total).toBe(total);
    expect(paginaExistencia.items.map((i) => i.id)).toEqual(ordenados.slice(0, 25));

    // Otras columnas de la tabla: todas aceptadas y con el total intacto.
    for (const columna of ["sku", "producto", "categoria", "promo", "minimo", "estado", "precio", "precioConIva", "iva", "actualizado"]) {
      const cuerpo = await json<Pagina>(
        await listarInventario(req(`inventory?pagina=1&limit=5&orden=${columna}&dir=desc`))
      );
      expect(cuerpo.items).toHaveLength(5);
      expect(cuerpo.total).toBe(total);
    }

    // Insertar durante el recorrido no entra con la ref inicial; una consulta nueva sí lo ve.
    const primera = await json<Pagina>(await listarInventario(req("inventory?pagina=1&limit=24")));
    const nuevoId = "it_NUEVO";
    // El alta toma el reloj de la base (default now), posterior al corte inicial.
    await db().insert(schema.inventoryItem).values({
      id: nuevoId, organizationId, sku: "SKU-NUEVO", name: "AAA Nuevo", unit: "pieza",
      priceMinor: 500, taxRateBps: null, stock: 1, minimumStock: 0, active: true,
    });
    const segundaConRef = await json<Pagina>(
      await listarInventario(req(`inventory?pagina=2&limit=24&ref=${primera.ref}`))
    );
    expect(segundaConRef.total).toBe(total);
    expect(segundaConRef.items.map((i) => i.id)).toEqual(esperado.slice(24, 48));
    const renovada = await json<Pagina>(await listarInventario(req("inventory?pagina=1&limit=24")));
    expect(renovada.totalGeneral).toBe(total + 1);
    expect(renovada.items[0]?.id).toBe(nuevoId);

    // Referencia de otra consulta / inválida / vencida.
    const otraConsulta = await listarInventario(req(`inventory?pagina=2&limit=24&q=cable&ref=${primera.ref}`));
    expect(otraConsulta.status).toBe(422);
    expect((await cuerpoError(otraConsulta)).error.code).toBe("invalid_ref");
    const invalida = await listarInventario(req("inventory?pagina=2&limit=24&ref=no-es-referencia"));
    expect(invalida.status).toBe(422);
    const consultaExp = huellaDeConsulta([
      ["pantalla", "inventario"], ["q", undefined], ["disponibilidad", ""], ["estado", "todos"],
      ["iva", ""], ["precioMin", undefined], ["precioMax", undefined], ["desde", undefined],
      ["hasta", undefined], ["reposicion", undefined], ["categorias", ""], ["sinCategoria", false],
      ["familia", undefined], ["perdida", false], ["orden", "nombre"], ["dir", "asc"], ["limit", 24],
    ]);
    const vencida = crearReferencia({
      consulta: consultaExp, corte: new Date().toISOString(),
      ahora: new Date(Date.now() - 31 * 60 * 1000),
    });
    const expirada = await listarInventario(req(`inventory?pagina=2&limit=24&ref=${vencida}`));
    expect(expirada.status).toBe(410);
    expect((await cuerpoError(expirada)).error.code).toBe("referencia_vencida");

    // Compatibilidad: sin parámetros devuelve todos los artículos como antes (más los nuevos).
    const legado = await json<{ items: ArticuloRespuesta[]; total?: number }>(await listarInventario(req("inventory")));
    expect(legado.total).toBeUndefined();
    expect(legado.items).toHaveLength(total + 1);
    expect(legado.items[0]).toMatchObject({ id: nuevoId, promoCodes: [] });

    // Aislamiento: otra organización no ve los artículos de la primera.
    vi.mocked(requireSession).mockResolvedValue({ organizationId: organizationB, userId, role: "owner" });
    const ajeno = await json<Pagina>(await listarInventario(req("inventory?pagina=1&limit=24")));
    expect(ajeno.total).toBe(5);
    expect(ajeno.items.every((i) => i.id.includes(organizationB.slice(-4)))).toBe(true);

    // Query inválida.
    expect((await listarInventario(req("inventory?pagina=1&orden=no-existe"))).status).toBe(422);
    expect((await listarInventario(req("inventory?pagina=1&desconocido=1"))).status).toBe(422);
  });
});

async function cuerpoError(respuesta: Response): Promise<{ error: { code: string } }> {
  return await respuesta.json() as { error: { code: string } };
}
