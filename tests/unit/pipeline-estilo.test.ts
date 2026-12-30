import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVES_TONO, type TonoEtapa } from "@/lib/pipeline-colores";
import {
  PUNTO_PRIORIDAD,
  SUPERFICIE_PIPELINE,
  clasesDeTono,
} from "@/components/pipeline/estilo-tablero";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

describe("139 — tablero limpia: tono de etapa a clases con tokens", () => {
  it("cada tono tiñe la columna con su token al 9 % sobre --bg-raised", () => {
    const token: Record<TonoEtapa, string> = {
      neutral: "--text-3",
      brand: "--accent",
      warning: "--warning",
      success: "--success",
      danger: "--danger",
    };
    for (const tono of CLAVES_TONO) {
      const { fondo } = clasesDeTono(tono);
      expect(fondo, tono).toContain(`color-mix(in_srgb,var(${token[tono]})_9%,var(--bg-raised))`);
    }
  });

  it("el título usa la tinta del tono y neutral el texto secundario", () => {
    expect(clasesDeTono("neutral").titulo).toBe("text-text-2");
    expect(clasesDeTono("brand").titulo).toBe("text-brand-text");
    expect(clasesDeTono("warning").titulo).toBe("text-warning-text");
    expect(clasesDeTono("success").titulo).toBe("text-success-text");
    expect(clasesDeTono("danger").titulo).toBe("text-danger-text");
  });

  it("el borde del contador mezcla el tono al 38 % y la tinta cambia por tema", () => {
    for (const tono of CLAVES_TONO) {
      const { bordeContador, tintaContador } = clasesDeTono(tono);
      expect(bordeContador, tono).toContain("_38%,transparent)");
      expect(tintaContador, tono).toContain("[[data-theme=dark]_&]:");
      expect(tintaContador, tono).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
    expect(clasesDeTono("neutral").tintaContador).toContain("text-text-2");
    expect(clasesDeTono("neutral").tintaContador).toContain("var(--border-strong)");
    expect(clasesDeTono("brand").tintaContador).toContain("var(--accent)");
    expect(clasesDeTono("warning").tintaContador).toContain("text-warning-soft");
    expect(clasesDeTono("success").tintaContador).toContain("text-success-soft");
    expect(clasesDeTono("danger").tintaContador).toContain("text-danger-soft");
  });

  it("la superficie del tablero es --bg-raised en claro y --bg-subtle en oscuro", () => {
    expect(SUPERFICIE_PIPELINE).toContain("bg-[var(--bg-raised)]");
    expect(SUPERFICIE_PIPELINE).toContain("[[data-theme=dark]_&]:bg-[var(--bg-subtle)]");
  });

  it("la prioridad como punto: alta ámbar, media tenue y baja gris, sin colores literales", () => {
    expect(PUNTO_PRIORIDAD.alta).toContain("var(--warning)");
    expect(PUNTO_PRIORIDAD.media).toContain("color-mix");
    expect(PUNTO_PRIORIDAD.media).toContain("var(--warning)");
    expect(PUNTO_PRIORIDAD.baja).toContain("var(--text-4)");
    for (const clases of Object.values(PUNTO_PRIORIDAD)) {
      expect(clases).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    }
  });
});

describe("139 — el tablero conserva comportamiento y no pinta hex", () => {
  const client = fuente("src/components/pipeline/pipeline-client.tsx");

  it("el contador circular conserva data-contador-etapa y su detalle accesible", () => {
    expect(client).toContain("data-contador-etapa");
    expect(client).toContain("title={detalle}");
    expect(client).toContain("aria-label={detalle}");
    expect(client).toContain("data-contador-etapa");
  });

  it("conserva la estructura y las piezas funcionales del tablero", () => {
    for (const marca of [
      'EsqueletoPipeline texto="Cargando pipeline…"',
      "data-columna={stage.id}",
      "data-cuerpo-columna",
      "data-trato-id={lead.id}",
      "Cargar más",
      "Fin de la columna",
      "Movido ahora",
    ]) {
      expect(client, marca).toContain(marca);
    }
    expect(client).not.toContain("PriorityBadge");
    expect(client).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
