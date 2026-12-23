import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { articuloPatchSchema } from "@/server/orders/articulo-patch";

/**
 * 081 — Guarda de aislamiento: toda consulta sobre `inventory_category` pasa
 * por `scoped()` con su columna de organización. Escanea el código (patrón de
 * los demás guardarraíles) en lugar de una base viva.
 */
const RAIZ = join(__dirname, "..", "..");
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf8");

function archivos(dir: string): string[] {
  return readdirSync(join(RAIZ, dir)).flatMap((nombre) => {
    const ruta = `${dir}/${nombre}`;
    return statSync(join(RAIZ, ruta)).isDirectory() ? archivos(ruta) : [ruta];
  });
}

/** Sentencias (hasta `;`) que leen, actualizan o borran la tabla de categorías. */
function sentenciasSobreCategorias(codigo: string): string[] {
  const inicio = /\.(from|update|delete)\((cat|schema\.inventoryCategory)\)/g;
  const salida: string[] = [];
  for (const m of codigo.matchAll(inicio)) {
    const resto = codigo.slice(m.index);
    // Una sentencia termina en `;` o, en `return await ...`, en el punto y coma de su cierre.
    salida.push(resto.slice(0, resto.indexOf(";") + 1));
  }
  return salida;
}

describe("categorías de inventario — aislamiento por organización", () => {
  const servicio = leer("src/server/orders/categorias.ts");

  it("el servicio tiene consultas y todas usan scoped() sobre la organización de la categoría", () => {
    const sentencias = sentenciasSobreCategorias(servicio);
    expect(sentencias.length).toBeGreaterThanOrEqual(8);
    for (const sentencia of sentencias) {
      expect(sentencia, sentencia).toMatch(/scoped\(\s*(cat|schema\.inventoryCategory)\.organizationId/);
    }
  });

  it("las altas llevan organizationId", () => {
    for (const m of servicio.matchAll(/\.insert\((cat|schema\.inventoryCategory)\)\.values\(\{([^}]*)\}/g)) {
      expect(m[2]).toContain("organizationId");
    }
  });

  it("las rutas no tocan la tabla: pasan por el servicio", () => {
    const rutas = archivos("src/app/api/inventory/categories");
    expect(rutas.length).toBeGreaterThanOrEqual(3);
    for (const ruta of rutas) {
      const codigo = leer(ruta);
      expect(codigo, ruta).not.toMatch(/inventoryCategory|getDb\(/);
      expect(codigo, ruta).toContain("session.organizationId");
    }
  });

  it("el listado de artículos une las categorías por id y por organización en la ruta paginada y la legado", () => {
    const listado = leer("src/server/orders/inventario-listado.ts");
    const join = ".leftJoin(cat, and(eq(cat.id, item.categoryId), eq(cat.organizationId, item.organizationId)))";
    const inicioPaginada = listado.indexOf("export async function listarInventarioPagina");
    const inicioLegado = listado.indexOf("export async function listarInventarioCompleto");
    expect(inicioPaginada).toBeGreaterThanOrEqual(0);
    expect(inicioLegado).toBeGreaterThan(inicioPaginada);
    const bloques = {
      paginada: listado.slice(inicioPaginada, inicioLegado),
      legado: listado.slice(inicioLegado),
    };
    for (const [nombre, bloque] of Object.entries(bloques)) {
      expect(bloque, `${nombre}: join por id y organización`).toContain(join);
      expect(bloque, `${nombre}: scoped por organización del artículo`).toMatch(/scoped\(\s*item\.organizationId\s*,\s*organizationId/);
    }
    expect((listado.match(/\.leftJoin\(cat,/g) ?? []).length, "solo los dos listados unen categorías").toBe(2);
    // La ruta delega en el módulo de listado; no vuelve a consultar categorías por su cuenta.
    const ruta = leer("src/app/api/inventory/route.ts");
    expect(ruta).not.toContain(".leftJoin(cat");
    expect(ruta).toContain("listarInventarioPagina");
    expect(ruta).toContain("listarInventarioCompleto");
  });

  it("solo el servicio de categorías escribe inventory_category", () => {
    for (const ruta of archivos("src")) {
      // El seed demo es la única excepción: recrea las categorías de la demo
      // (con `--reset` las borra y las vuelve a sembrar con su ícono).
      if (
        ruta === "src/server/orders/categorias.ts" ||
        ruta === "src/lib/db/schema.ts" ||
        ruta === "src/server/seed/demo.ts"
      )
        continue;
      if (!/\.(ts|tsx)$/.test(ruta)) continue;
      // Otras fases (seed, F4) pueden añadir su excepción explícita aquí.
      expect(leer(ruta), ruta).not.toMatch(/\.(insert|update|delete)\((schema\.)?inventoryCategory\)/);
    }
  });
});

describe("articuloPatchSchema — categoryId", () => {
  it("acepta un id, null para quitar, y cuenta como cambio por sí solo", () => {
    expect(articuloPatchSchema.safeParse({ categoryId: "icat_abc" }).success).toBe(true);
    expect(articuloPatchSchema.safeParse({ categoryId: null }).success).toBe(true);
  });
  it("sigue estricto y exige al menos un campo", () => {
    expect(articuloPatchSchema.safeParse({ categoryId: "a", otro: 1 }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({ categoryId: "" }).success).toBe(false);
    expect(articuloPatchSchema.safeParse({}).success).toBe(false);
  });
});
