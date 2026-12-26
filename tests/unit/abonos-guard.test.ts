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
 * pedido sobrepagado sin que nada truene. Este test escanea `src/` y falla si
 * algo distinto de la puerta escribe en la tabla. Si estás leyendo esto porque
 * se puso rojo: no lo relajes; enruta tu cambio por `server/orders/pagos.ts`.
 */

const SRC = path.resolve(import.meta.dirname, "..", "..", "src");
const PUERTA = path.join("server", "orders", "pagos.ts");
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
  const alias = [...code.matchAll(/\borderPayment\s*:\s*(\w+)/g)].map((m) => m[1]!);
  return ["orderPayment", ...alias];
}

function escribeEnLaTabla(code: string): boolean {
  if (!code.includes("orderPayment")) return false;
  return aliasesDeLaTabla(code).some((a) =>
    new RegExp(`\\.(insert|update|delete)\\(\\s*(?:schema\\.)?${a}\\b`).test(code));
}

describe("guardarraíl: una sola puerta escribe los abonos", () => {
  it("ningún archivo fuera de pagos.ts inserta, actualiza o borra order_payment", () => {
    const infractores = archivosTs(SRC)
      .filter((f) => !f.endsWith(PUERTA) && !f.endsWith(DEFINICION))
      .filter((f) => escribeEnLaTabla(readFileSync(f, "utf8")))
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

  it("detecta una escritura con el nombre completo o con alias", () => {
    expect(escribeEnLaTabla("await db.insert(schema.orderPayment).values(x)")).toBe(true);
    expect(escribeEnLaTabla("const { orderPayment: p } = schema; await tx.update(p).set({})")).toBe(true);
    expect(escribeEnLaTabla("await db.select().from(schema.orderPayment)")).toBe(false);
  });
});
