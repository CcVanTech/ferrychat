import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardarraíl de los abonos (086/090).
 *
 * La regla «la suma de abonos activos no supera el total del pedido» NO la
 * fuerza la base: la sostiene el bloqueo del pedido (`FOR NO KEY UPDATE`) que
 * toma `registrarAbono`/`anularAbono` antes de leer lo abonado. Un camino que
 * escriba `order_payment` por su cuenta se salta ese bloqueo y puede dejar un
 * pedido sobrepagado sin que nada truene. La única excepción es el fixture
 * transaccional de `ferreteria-ec`: inserta el historial de pedidos recién
 * creados, sin actualizar ni borrar abonos. El runtime sigue usando pagos.ts.
 */

const SRC = path.resolve(import.meta.dirname, "..", "..", "src");
const PUERTA = path.join("server", "orders", "pagos.ts");
const FIXTURE = path.join("server", "seed", "cobro-demo.ts");
// El schema define la tabla, no escribe en ella.
const DEFINICION = path.join("lib", "db", "schema.ts");

function archivosTs(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return archivosTs(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

/** Alias con los que un archivo conoce la tabla: `orderPayment` y `orderPayment: pago`. */
function aliasesDeLaTabla(code: string): string[] {
  const alias = [
    ...code.matchAll(/\borderPayment\s*:\s*(\w+)/g),
    ...code.matchAll(/\b(?:const|let|var)\s+(\w+)\s*=\s*schema\.orderPayment\b/g),
  ].map((m) => m[1]!);
  return ["orderPayment", ...alias];
}

function escribeEnLaTabla(code: string, operaciones = "insert|update|delete"): boolean {
  if (!code.includes("orderPayment")) return false;
  return aliasesDeLaTabla(code).some((a) =>
    new RegExp(`\\.(${operaciones})\\(\\s*(?:schema\\.)?${a}\\b`).test(code));
}

describe("guardarraíl: una sola puerta escribe los abonos", () => {
  it("ningún camino operativo fuera de pagos.ts escribe order_payment y el fixture solo inserta", () => {
    const infractores = archivosTs(SRC)
      .filter((f) => !f.endsWith(PUERTA) && !f.endsWith(DEFINICION))
      .filter((f) => escribeEnLaTabla(readFileSync(f, "utf8"), f.endsWith(FIXTURE) ? "update|delete" : undefined))
      .map((f) => path.relative(SRC, f));
    expect(
      infractores,
      `Estos archivos escriben abonos sin el bloqueo del pedido. Usa registrarAbono()/anularAbono() de server/orders/pagos.ts:\n` +
        infractores.map((f) => `  · ${f}`).join("\n")
    ).toEqual([]);
  });

  it("la puerta sí escribe abonos (el test detectaría el patrón)", () => {
    expect(escribeEnLaTabla(readFileSync(path.join(SRC, PUERTA), "utf8"))).toBe(true);
  });

  it("solo el sembrador consume el constructor del historial de abonos", () => {
    const sembrador = path.join("server", "seed", "demo.ts");
    const referencias = archivosTs(SRC)
      // Cualquier mención del módulo: import, import() o reexportación.
      .filter((f) => /["'][^"']*\/cobro-demo["']/.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(referencias).toEqual([sembrador]);
    // Y el sembrador no lo vuelve a exportar.
    expect(readFileSync(path.join(SRC, sembrador), "utf8"))
      .not.toMatch(/export\s*\{[^}]*\bsembrar(Abonos|Devolucion)\b/);
  });

  it("el fixture no tiene otra vía de modificar: ni upsert ni SQL a mano", () => {
    expect(readFileSync(path.join(SRC, FIXTURE), "utf8"))
      .not.toMatch(/onConflictDoUpdate|\.execute\(|\bsql`/);
  });

  it("detecta una escritura con el nombre completo o con alias", () => {
    expect(escribeEnLaTabla("await db.insert(schema.orderPayment).values(x)")).toBe(true);
    expect(escribeEnLaTabla("const { orderPayment: p } = schema; await tx.update(p).set({})")).toBe(true);
    expect(escribeEnLaTabla("const p = schema.orderPayment; await tx.delete(p)")).toBe(true);
    expect(escribeEnLaTabla("await db.select().from(schema.orderPayment)")).toBe(false);
  });
});
