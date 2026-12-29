import { describe, expect, it } from "vitest";
import {
  cumpleFiltros,
  FILTROS_VACIOS,
  hayFiltros,
  isOrigen,
  ORIGEN_LABELS,
  ORIGEN_VALUES,
  type FiltrosPipeline,
  type OrigenValue,
} from "@/lib/pipeline-filtros";

const lead = (priority: "alta" | "media" | "baja" | null, origin: OrigenValue | null) => ({
  priority,
  origin,
});

describe("catálogo de origen (086)", () => {
  it("es el fijado por el CHECK de contact.origin y todo valor tiene etiqueta", () => {
    expect([...ORIGEN_VALUES]).toEqual(["whatsapp", "instagram", "facebook", "tiktok", "otro"]);
    for (const o of ORIGEN_VALUES) expect(ORIGEN_LABELS[o]).toBeTruthy();
  });

  it("valida entradas basura", () => {
    expect(isOrigen("instagram")).toBe(true);
    expect(isOrigen("messenger")).toBe(false); // no está en el CHECK
    expect(isOrigen(null)).toBe(false);
    expect(isOrigen("")).toBe(false);
  });
});

describe("filtros vacíos no esconden nada", () => {
  it("sin filtros, todo trato pasa", () => {
    expect(hayFiltros(FILTROS_VACIOS)).toBe(false);
    for (const p of [null, "alta", "baja"] as const) {
      for (const o of [null, "whatsapp", "tiktok"] as const) {
        expect(cumpleFiltros(lead(p, o), FILTROS_VACIOS)).toBe(true);
      }
    }
  });
});

describe("filtro por prioridad", () => {
  const base: FiltrosPipeline = { ...FILTROS_VACIOS, prioridades: ["alta"] };

  it("solo muestra la prioridad elegida", () => {
    expect(cumpleFiltros(lead("alta", "whatsapp"), base)).toBe(true);
    expect(cumpleFiltros(lead("media", "whatsapp"), base)).toBe(false);
    expect(cumpleFiltros(lead(null, "whatsapp"), base)).toBe(false);
  });

  it("varias prioridades se combinan en O", () => {
    const f: FiltrosPipeline = { ...FILTROS_VACIOS, prioridades: ["alta", "baja"] };
    expect(cumpleFiltros(lead("alta", "whatsapp"), f)).toBe(true);
    expect(cumpleFiltros(lead("baja", "whatsapp"), f)).toBe(true);
    expect(cumpleFiltros(lead("media", "whatsapp"), f)).toBe(false);
  });

  it("«Sin prioridad» casa el NULL y convive con las demás (O)", () => {
    const f: FiltrosPipeline = { ...FILTROS_VACIOS, prioridades: ["alta"], sinPrioridad: true };
    expect(cumpleFiltros(lead("alta", "whatsapp"), f)).toBe(true);
    expect(cumpleFiltros(lead(null, "whatsapp"), f)).toBe(true);
    expect(cumpleFiltros(lead("media", "whatsapp"), f)).toBe(false);
  });
});

describe("filtro por origen", () => {
  it("solo muestra el origen elegido", () => {
    const f: FiltrosPipeline = { ...FILTROS_VACIOS, origenes: ["instagram"] };
    expect(cumpleFiltros(lead("alta", "instagram"), f)).toBe(true);
    expect(cumpleFiltros(lead("alta", "whatsapp"), f)).toBe(false);
    expect(cumpleFiltros(lead("alta", null), f)).toBe(false);
  });

  it("«Sin origen» casa el NULL", () => {
    const f: FiltrosPipeline = { ...FILTROS_VACIOS, sinOrigen: true };
    expect(cumpleFiltros(lead("alta", null), f)).toBe(true);
    expect(cumpleFiltros(lead("alta", "whatsapp"), f)).toBe(false);
  });
});

describe("combinación de dimensiones (Y)", () => {
  it("un trato debe pasar prioridad Y origen", () => {
    const f: FiltrosPipeline = {
      prioridades: ["alta"],
      sinPrioridad: false,
      origenes: ["instagram"],
      sinOrigen: false,
    };
    expect(cumpleFiltros(lead("alta", "instagram"), f)).toBe(true);
    expect(cumpleFiltros(lead("alta", "whatsapp"), f)).toBe(false); // falla origen
    expect(cumpleFiltros(lead("media", "instagram"), f)).toBe(false); // falla prioridad
  });

  it("«Sin origen» + «Sin prioridad» solo muestra el NULL de ambas", () => {
    const f: FiltrosPipeline = { ...FILTROS_VACIOS, sinPrioridad: true, sinOrigen: true };
    expect(cumpleFiltros(lead(null, null), f)).toBe(true);
    expect(cumpleFiltros(lead(null, "whatsapp"), f)).toBe(false);
    expect(cumpleFiltros(lead("alta", null), f)).toBe(false);
  });
});

describe("hayFiltros", () => {
  it("detecta cualquier dimensión activa", () => {
    expect(hayFiltros({ ...FILTROS_VACIOS, prioridades: ["alta"] })).toBe(true);
    expect(hayFiltros({ ...FILTROS_VACIOS, sinPrioridad: true })).toBe(true);
    expect(hayFiltros({ ...FILTROS_VACIOS, origenes: ["otro"] })).toBe(true);
    expect(hayFiltros({ ...FILTROS_VACIOS, sinOrigen: true })).toBe(true);
  });
});
