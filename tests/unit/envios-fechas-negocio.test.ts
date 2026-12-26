import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { fechaCivilEnZona as fechaCivilEnZonaApp, hoyEnZona } from "@/lib/fechas";
import {
  ZONA_POR_DEFECTO,
  fechaCivilDelNegocio,
  fechaCivilEnZona,
  partesCiviles,
  sumarDiasCiviles,
  zonaEfectiva,
  zonaNegocioDeContacto,
} from "../../scripts/lib/fechas-negocio.mjs";

const MX = "America/Mexico_City";
const GYE = "America/Guayaquil";
const RAIZ = path.resolve(import.meta.dirname, "../..");

/**
 * O4 (issue #14, rama test/14-fechas-envios) — Frontera de fechas civiles de
 * los arneses de Envíos y seguimiento de cobro. Todo es determinista: relojes
 * fijos, sin base de datos, sin app y sin depender de la zona local del proceso.
 */
describe("O4 — fechas civiles del negocio en los arneses", () => {
  it("2026-12-23T05:30:00Z: «mañana» es 23 en CDMX y 24 en Guayaquil", () => {
    const ahora = new Date("2026-12-23T05:30:00Z");
    expect(fechaCivilDelNegocio(ahora, MX, 0)).toBe("2026-12-22");
    expect(fechaCivilDelNegocio(ahora, MX, 1)).toBe("2026-12-23");
    expect(fechaCivilDelNegocio(ahora, GYE, 0)).toBe("2026-12-23");
    expect(fechaCivilDelNegocio(ahora, GYE, 1)).toBe("2026-12-24");
    expect(fechaCivilDelNegocio(ahora, GYE, -1)).toBe("2026-12-22");
  });

  it("2026-12-23T06:00:00Z: ya es 23 en ambas zonas y «mañana» es 24", () => {
    const ahora = new Date("2026-12-23T06:00:00Z");
    for (const zona of [MX, GYE]) {
      expect(fechaCivilDelNegocio(ahora, zona, 0), zona).toBe("2026-12-23");
      expect(fechaCivilDelNegocio(ahora, zona, 1), zona).toBe("2026-12-24");
    }
  });

  it("fin de mes: 2026-04-30T05:30:00Z cruza de abril a mayo en Guayaquil, no en CDMX", () => {
    const ahora = new Date("2026-04-30T05:30:00Z");
    expect(fechaCivilDelNegocio(ahora, MX, 0)).toBe("2026-04-29");
    expect(fechaCivilDelNegocio(ahora, MX, 1)).toBe("2026-04-30");
    expect(fechaCivilDelNegocio(ahora, GYE, 0)).toBe("2026-04-30");
    expect(fechaCivilDelNegocio(ahora, GYE, 1)).toBe("2026-05-01");
  });

  it("cambio de año: 2026-12-31T05:30:00Z cruza a 2027 en Guayaquil, no en CDMX", () => {
    const ahora = new Date("2026-12-31T05:30:00Z");
    expect(fechaCivilDelNegocio(ahora, MX, 0)).toBe("2026-12-30");
    expect(fechaCivilDelNegocio(ahora, MX, 1)).toBe("2026-12-31");
    expect(fechaCivilDelNegocio(ahora, GYE, 0)).toBe("2026-12-31");
    expect(fechaCivilDelNegocio(ahora, GYE, 1)).toBe("2027-01-01");
  });

  it("cambio de año a las 06:00 UTC: ambas zonas ya es 31 dic y «mañana» es 2027-01-01", () => {
    const ahora = new Date("2026-12-31T06:00:00Z");
    for (const zona of [MX, GYE]) {
      expect(fechaCivilDelNegocio(ahora, zona, 0), zona).toBe("2026-12-31");
      expect(fechaCivilDelNegocio(ahora, zona, 1), zona).toBe("2027-01-01");
    }
  });

  it("la aritmética civil cruza mes, año y bisiesto sin sumar 24 h a un instante", () => {
    expect(sumarDiasCiviles("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDiasCiviles("2027-01-01", -1)).toBe("2026-12-31");
    expect(sumarDiasCiviles("2028-02-28", 1)).toBe("2028-02-29");
    expect(sumarDiasCiviles("2027-02-28", 1)).toBe("2027-03-01");
    expect(sumarDiasCiviles("2026-02-30", 1)).toBeNull();
    expect(partesCiviles("2026-02-30")).toBeNull();
    expect(fechaCivilDelNegocio(new Date("invalida"), MX, 1)).toBeNull();
  });

  it("la zona efectiva es la de la organización si es IANA; si no, la de por defecto", () => {
    expect(zonaEfectiva(GYE)).toBe(GYE);
    expect(zonaEfectiva("America/Mexico_City")).toBe(MX);
    expect(zonaEfectiva(undefined)).toBe(ZONA_POR_DEFECTO);
    expect(zonaEfectiva("")).toBe(ZONA_POR_DEFECTO);
    expect(zonaEfectiva("Marte/Olimpo")).toBe(ZONA_POR_DEFECTO);
    expect(zonaEfectiva(123)).toBe(ZONA_POR_DEFECTO);
  });

  it("coincide con la regla de la app (src/lib/fechas) en todos los relojes fijos", () => {
    for (const iso of [
      "2026-12-23T05:30:00Z",
      "2026-12-23T06:00:00Z",
      "2026-04-30T05:30:00Z",
      "2026-12-31T05:30:00Z",
      "2026-12-31T06:00:00Z",
    ]) {
      const ahora = new Date(iso);
      for (const zona of [MX, GYE]) {
        expect(fechaCivilEnZona(ahora, zona), `${iso} ${zona}`).toBe(fechaCivilEnZonaApp(ahora, zona));
        expect(fechaCivilDelNegocio(ahora, zona, 0), `${iso} ${zona}`).toBe(hoyEnZona(ahora, zona));
      }
    }
  });

  it("no depende del TZ del proceso: dos procesos con zonas distintas dan lo mismo", () => {
    const modulo = pathToFileURL(path.join(RAIZ, "scripts/lib/fechas-negocio.mjs")).href;
    const guion = `
      import { fechaCivilDelNegocio } from ${JSON.stringify(modulo)};
      const ahora = new Date("2026-12-23T05:30:00Z");
      const local = new Date(ahora);
      const dos = (n) => String(n).padStart(2, "0");
      console.log(JSON.stringify({
        mx: fechaCivilDelNegocio(ahora, "America/Mexico_City", 1),
        gye: fechaCivilDelNegocio(ahora, "America/Guayaquil", 1),
        local: \`\${local.getFullYear()}-\${dos(local.getMonth() + 1)}-\${dos(local.getDate())}\`,
      }));
    `;
    const correr = (TZ: string) => {
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", guion], {
        env: { ...process.env, TZ },
        encoding: "utf8",
      });
      expect(r.status, r.stderr).toBe(0);
      return JSON.parse(r.stdout.trim()) as { mx: string; gye: string; local: string };
    };
    const tokio = correr("Asia/Tokyo");
    const losAngeles = correr("America/Los_Angeles");
    expect(tokio).toMatchObject({ mx: "2026-12-23", gye: "2026-12-24" });
    expect(losAngeles).toMatchObject({ mx: "2026-12-23", gye: "2026-12-24" });
    // El reloj local de cada proceso sí difiere: la prueba no es vacía.
    expect(tokio.local).toBe("2026-12-23");
    expect(losAngeles.local).toBe("2026-12-22");
  });

  it("lee la zona de la organización del contacto con un SELECT y sin cambiar configuración", async () => {
    const crearSqlFalso = (filas: Array<{ timezone?: string | null }>) => {
      const llamadas: Array<{ textos: string[]; valores: unknown[] }> = [];
      const sql = ((textos: TemplateStringsArray, ...valores: unknown[]) => {
        llamadas.push({ textos: [...textos], valores });
        return Promise.resolve(filas);
      }) as unknown as Parameters<typeof zonaNegocioDeContacto>[0];
      return { sql, llamadas };
    };

    for (const [fila, esperada] of [
      [{ timezone: GYE }, GYE],
      [{ timezone: MX }, MX],
      [{ timezone: "Marte/Olimpo" }, ZONA_POR_DEFECTO],
      [{ timezone: null }, ZONA_POR_DEFECTO],
      [{}, ZONA_POR_DEFECTO],
    ] as const) {
      const { sql, llamadas } = crearSqlFalso([fila]);
      await expect(zonaNegocioDeContacto(sql, "ct_prueba")).resolves.toBe(esperada);
      expect(llamadas).toHaveLength(1);
      const consulta = llamadas[0]!.textos.join(" ").replace(/\s+/g, " ").trim().toLowerCase();
      expect(consulta).toContain("select");
      expect(consulta).toContain("calendar_settings");
      expect(consulta).toContain("c.organization_id");
      expect(consulta).not.toMatch(/\b(insert|update|delete|alter|truncate)\b/);
      expect(llamadas[0]!.valores).toEqual(["ct_prueba"]);
    }
  });

  it("los dos arneses usan la zona de la organización y no fechas locales", () => {
    for (const archivo of ["scripts/e2e-envios.mjs", "scripts/e2e-seguimiento-cobro.mjs"]) {
      const codigo = readFileSync(path.join(RAIZ, archivo), "utf8");
      expect(codigo, archivo).toContain("zonaNegocioDeContacto");
      expect(codigo, archivo).toContain("fechaCivilDelNegocio");
      expect(codigo, archivo).not.toMatch(/\.(setDate|getDate|getMonth|getFullYear)\s*\(/);
    }
  });
});
