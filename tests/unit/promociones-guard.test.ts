import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 094 — Guardarraíles de las puertas únicas de promociones.
 *
 * - Solo `server/orders/promo.ts` escribe canjes (`registrarCanje` /
 *   `liberarCanjeActivo`): otro camino podría saltarse el bloqueo de la fila
 *   de la promo y sobrevender el cupo.
 * - Solo `server/promos.ts` administra códigos (alta/edición/baja): las rutas
 *   delegan en el servicio y respetan la bandera y el rol. La única excepción
 *   es `server/seed/promos-demo.ts`: fixture que solo inserta códigos y sus
 *   familias, consumido por el seed.
 */

const SRC = path.resolve(import.meta.dirname, "..", "..", "src");
const PUERTA_CANJES = path.join("server", "orders", "promo.ts");
const PUERTA_PROMOS = path.join("server", "promos.ts");
const SCHEMA = path.join("lib", "db", "schema.ts");
const FIXTURE = path.join("server", "seed", "promos-demo.ts");
const TABLAS_DEL_FIXTURE = ["promoCode", "promoCodeFamily"];

function archivosTs(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return archivosTs(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

function aliasDeTabla(code: string, tabla: string): string[] {
  const alias = new Set([tabla]);
  for (const m of code.matchAll(new RegExp(`(?:const|let|var)\\s+(\\w+)\\s*=\\s*schema\\.${tabla}\\b`, "g"))) {
    alias.add(m[1]!);
  }
  for (const m of code.matchAll(new RegExp(`\\b${tabla}\\s*:\\s*(\\w+)`, "g"))) alias.add(m[1]!);
  return [...alias];
}

function escribeTabla(code: string, tabla: string, operaciones = "insert|update"): boolean {
  if (!code.includes(tabla)) return false;
  // Solo altas/modificaciones: los borrados de limpieza del seed (`resetDomain`)
  // eliminan datos de dominio y no son una vía para canjear ni administrar.
  return aliasDeTabla(code, tabla).some((a) =>
    new RegExp(`\\.(${operaciones})\\(\\s*(?:schema\\.)?${a}\\b`).test(code));
}

describe("094 — una sola puerta escribe canjes y administra códigos", () => {
  it("solo server/orders/promo.ts inserta o actualiza promo_redemption", () => {
    const infractores = archivosTs(SRC)
      .filter((f) => !f.endsWith(PUERTA_CANJES) && !f.endsWith(SCHEMA))
      .filter((f) => escribeTabla(readFileSync(f, "utf8"), "promoRedemption"))
      .map((f) => path.relative(SRC, f));
    expect(infractores, `Escribe canjes fuera de ${PUERTA_CANJES}: ${infractores.join(", ")}`).toEqual([]);
    expect(escribeTabla(readFileSync(path.join(SRC, PUERTA_CANJES), "utf8"), "promoRedemption")).toBe(true);
  });

  it("solo server/promos.ts escribe promo_code, promo_code_item y promo_code_family", () => {
    for (const tabla of ["promoCode", "promoCodeItem", "promoCodeFamily"]) {
      const infractores = archivosTs(SRC)
        .filter((f) => !f.endsWith(PUERTA_PROMOS) && !f.endsWith(SCHEMA))
        .filter((f) => !(f.endsWith(FIXTURE) && TABLAS_DEL_FIXTURE.includes(tabla)))
        .filter((f) => escribeTabla(readFileSync(f, "utf8"), tabla))
        .map((f) => path.relative(SRC, f));
      expect(infractores, `Escribe ${tabla} fuera de ${PUERTA_PROMOS}: ${infractores.join(", ")}`).toEqual([]);
    }
    const puerta = readFileSync(path.join(SRC, PUERTA_PROMOS), "utf8");
    expect(escribeTabla(puerta, "promoCode")).toBe(true);
    expect(escribeTabla(puerta, "promoCodeItem")).toBe(true);
    expect(escribeTabla(puerta, "promoCodeFamily")).toBe(true);
  });

  it("el fixture de la demo solo inserta y solo lo consume el sembrador", () => {
    const fixture = readFileSync(path.join(SRC, FIXTURE), "utf8");
    for (const tabla of TABLAS_DEL_FIXTURE) {
      expect(escribeTabla(fixture, tabla, "update|delete"), tabla).toBe(false);
    }
    expect(fixture).not.toMatch(/onConflictDoUpdate|\.execute\(|\bsql`/);
    const consumidores = archivosTs(SRC)
      .filter((f) => /["'][^"']*\/promos-demo["']/.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(consumidores).toEqual([path.join("server", "seed", "demo.ts")]);
  });
});
