import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Consistencia de diseño (docs/design/reglas.md). Solo lee fuentes de src/:
// sin navegador, DB ni red. Las excepciones son deuda preexistente, explícita
// por archivo y con recuento exacto: si cambia, la prueba falla hasta que la
// lista se actualice a propósito.

const RAIZ = path.resolve(import.meta.dirname, "..", "..");
const CAJON_MODULO = "src/components/lista/cajon-detalle.tsx";

type Hallazgo = { ruta: string; linea: number; fragmento: string };
type Regla = { id: string; patron: RegExp; alternativa: string };

function buscar(ruta: string, codigo: string, patron: RegExp): Hallazgo[] {
  return [...codigo.matchAll(new RegExp(patron.source, "g"))].map((m) => ({
    ruta,
    linea: codigo.slice(0, m.index ?? 0).split("\n").length,
    fragmento: m[0],
  }));
}

function fuentesDeSrc(): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const entrada of readdirSync(path.join(RAIZ, "src"), { recursive: true })) {
    const relativa = String(entrada);
    if (!/\.tsx?$/.test(relativa)) continue;
    const ruta = `src/${relativa.split(path.sep).join("/")}`;
    mapa.set(ruta, readFileSync(path.join(RAIZ, ruta), "utf8"));
  }
  return mapa;
}

// Se lee una sola vez por archivo de prueba.
const FUENTES = fuentesDeSrc();

const CONFIRM_NATIVO: Regla = {
  id: "window.confirm",
  patron: /\bwindow\.confirm\s*\(/,
  alternativa: "usa ConfirmDialog (`@/components/ui/confirm-dialog`) en vez de window.confirm",
};

const COLOR_LITERAL: Regla = {
  id: "color literal de Tailwind",
  patron:
    /(?<![\w-])(?:text|bg|border|ring|from|via|to|fill|stroke|outline|divide|placeholder|shadow|accent|decoration|caret)-(?:white|black|\[#[0-9a-fA-F]{3,8}\])(?![\w-])/,
  alternativa: "usa un token de globals.css mapeado en tailwind.config.ts (p. ej. text-primary-foreground, bg-background, text-foreground) y revisa claro y oscuro",
};

const PANEL_PROPIO = /role="dialog"|aria-modal|createPortal\(/;

// Excepciones preexistentes (docs/design/reglas.md, «Deuda conocida»).
const EXCEPCIONES_CONFIRM: Record<string, number> = {
  "src/components/agent/agent-client.tsx": 1,
  "src/components/inbox/inbox-client.tsx": 1,
  "src/components/settings/llaves-api-client.tsx": 1,
  "src/components/settings/oauth-apps.tsx": 1,
  "src/components/settings/quick-replies-client.tsx": 1,
  "src/components/settings/whatsapp-wizard.tsx": 1,
};

// Marcas de terceros (WhatsApp, Instagram, Messenger, TikTok, paleta de avatar)
// y deuda sin marca: texto blanco de avatar, cierre en hover de avisos y tic de lectura.
const EXCEPCIONES_COLOR: Record<string, number> = {
  "src/components/avatar.tsx": 1,
  "src/components/channel-badge.tsx": 9,
  "src/lib/utils.ts": 8,
  "src/components/esperando/aviso-esperando.tsx": 4,
  "src/components/inbox/message-thread.tsx": 1,
};

// Consumidores conocidos de CajonDetalle y recuento exacto de <CajonDetalle>.
const CONSUMIDORES_CAJON: Record<string, { area: string; usos: number }> = {
  "src/components/orders/orders-client.tsx": { area: "Pedidos", usos: 2 },
  "src/components/settings/persona-panel.tsx": { area: "Equipo", usos: 1 },
  "src/components/settings/perfil-panel.tsx": { area: "Equipo", usos: 1 },
  "src/components/inventory/inventory-client.tsx": { area: "Inventario", usos: 1 },
  "src/components/contacts/contacto-panel.tsx": { area: "Contactos", usos: 1 },
  "src/components/pipeline/lead-drawer.tsx": { area: "Pipeline", usos: 1 },
};

function hallazgosDe(patron: RegExp): Hallazgo[] {
  return [...FUENTES].flatMap(([ruta, codigo]) => buscar(ruta, codigo, patron));
}

// Compara hallazgos reales con las excepciones. Sin excepción o con recuento
// distinto, falla; una excepción que ya no hace falta también falla.
function contrastar(regla: Regla, hallazgos: Hallazgo[], excepciones: Record<string, number>): string[] {
  const errores: string[] = [];
  const porArchivo = new Map<string, Hallazgo[]>();
  for (const h of hallazgos) porArchivo.set(h.ruta, [...(porArchivo.get(h.ruta) ?? []), h]);

  for (const [ruta, lista] of porArchivo) {
    const permitidas = excepciones[ruta] ?? 0;
    if (lista.length === permitidas) continue;
    for (const h of lista) {
      errores.push(
        `${h.ruta}:${h.linea}: ${regla.id} (${h.fragmento}), hay ${lista.length} y se permiten ${permitidas}; alternativa: ${regla.alternativa}`,
      );
    }
  }
  for (const [ruta, permitidas] of Object.entries(excepciones)) {
    const reales = porArchivo.get(ruta)?.length ?? 0;
    if (reales !== permitidas) {
      errores.push(
        `${ruta}: excepción de ${regla.id} desactualizada, hay ${reales} y la lista dice ${permitidas}; actualiza EXCEPCIONES en tests/unit/consistencia-diseno.test.ts`,
      );
    }
  }
  return errores;
}

function revisarConsumidorCajon(ruta: string, codigo: string | undefined, usos: number): string[] {
  if (codigo === undefined) {
    return [`${ruta}:1: el consumidor conocido de CajonDetalle no existe; actualiza CONSUMIDORES_CAJON si se movió`];
  }
  const errores: string[] = [];
  const importa = /import\s*\{[^}]*\bCajonDetalle\b[^}]*\}\s*from\s*"@\/components\/lista\/cajon-detalle"/;
  if (!importa.test(codigo)) {
    errores.push(
      `${ruta}:1: no importa CajonDetalle de "@/components/lista/cajon-detalle"; alternativa: abre el detalle con ese componente, no con un panel propio`,
    );
  }
  const apariciones = buscar(ruta, codigo, /<CajonDetalle[\s>]/).length;
  if (apariciones !== usos) {
    errores.push(
      `${ruta}: hay ${apariciones} <CajonDetalle>, la lista dice ${usos}; si es intencional, actualiza CONSUMIDORES_CAJON`,
    );
  }
  for (const h of buscar(ruta, codigo, PANEL_PROPIO)) {
    errores.push(
      `${ruta}:${h.linea}: panel propio (${h.fragmento}); alternativa: CajonDetalle para ver o ajustar, DialogoModal para crear, ConfirmDialog para confirmar`,
    );
  }
  return errores;
}

function redefinicionesDeCajon(fuentes: Map<string, string>): string[] {
  return [...fuentes]
    .filter(([ruta]) => ruta !== CAJON_MODULO)
    .flatMap(([ruta, codigo]) =>
      buscar(ruta, codigo, /(?:function|const|let|class)\s+CajonDetalle\b/).map(
        (h) => `${h.ruta}:${h.linea}: redefine CajonDetalle; alternativa: importa el componente de ${CAJON_MODULO}`,
      ),
    );
}

describe("detectores de consistencia (ejemplos en memoria)", () => {
  const cuenta = (regla: Regla, codigo: string) => buscar("mem.tsx", codigo, regla.patron).length;

  it("window.confirm: detecta la llamada y no el texto de un comentario ni otras funciones", () => {
    expect(cuenta(CONFIRM_NATIVO, 'if (!window.confirm("¿Borrar?")) return;')).toBe(1);
    expect(cuenta(CONFIRM_NATIVO, "const ok = window.confirm (`x`)")).toBe(1);
    expect(cuenta(CONFIRM_NATIVO, "// usa `window.confirm`. Lleva el foco al cancelar")).toBe(0);
    expect(cuenta(CONFIRM_NATIVO, 'window.confirmado("x"); confirmDialog("x")')).toBe(0);
    // Un confirm() local (p. ej. una función del componente) queda fuera a propósito.
    expect(cuenta(CONFIRM_NATIVO, "async function confirm() {} void confirm()")).toBe(0);
  });

  it("color literal: detecta blanco, negro y hex en clases, con o sin variante", () => {
    expect(cuenta(COLOR_LITERAL, 'className="text-white"')).toBe(1);
    expect(cuenta(COLOR_LITERAL, '"hover:bg-black/5 dark:hover:bg-white/10"')).toBe(2);
    expect(cuenta(COLOR_LITERAL, '"bg-gradient-to-tr from-[#f9ce34] via-[#ee2a7b]"')).toBe(2);
    expect(cuenta(COLOR_LITERAL, '"fill-white" + "text-[#53bdeb]" + "bg-[#abc]"')).toBe(3);
  });

  it("color literal: ignora tokens, medidas, variables CSS y prefijos que no son color", () => {
    expect(cuenta(COLOR_LITERAL, '"text-foreground bg-background ring-offset-background"')).toBe(0);
    expect(cuenta(COLOR_LITERAL, '"bg-overlay text-[12.5px] text-whitesmoke"')).toBe(0);
    expect(cuenta(COLOR_LITERAL, '"my-text-white bg-[var(--bg)] bg-[#zzz]"')).toBe(0);
    expect(cuenta(COLOR_LITERAL, '"--bg: #ffffff; --text: #141a17;"')).toBe(0);
  });

  it("CajonDetalle: un consumidor sin import, con otro recuento o con panel propio falla", () => {
    const bien = 'import { CajonDetalle } from "@/components/lista/cajon-detalle";\n<CajonDetalle abierto>x</CajonDetalle>';
    expect(revisarConsumidorCajon("mem.tsx", bien, 1)).toEqual([]);

    const sinImport = "<CajonDetalle abierto>x</CajonDetalle>";
    expect(revisarConsumidorCajon("mem.tsx", sinImport, 1)[0]).toMatch(/^mem\.tsx:1: no importa CajonDetalle/);

    const dosUsos = `${bien}\n<CajonDetalle\n abierto>y</CajonDetalle>`;
    expect(revisarConsumidorCajon("mem.tsx", dosUsos, 1)[0]).toMatch(/hay 2 <CajonDetalle>, la lista dice 1/);

    const propio = `${bien}\n<div role="dialog" aria-modal="true">z</div>`;
    const errores = revisarConsumidorCajon("mem.tsx", propio, 1);
    expect(errores).toHaveLength(2);
    expect(errores[0]).toMatch(/^mem\.tsx:3: panel propio \(role="dialog"\)/);
    expect(errores[1]).toMatch(/^mem\.tsx:3: panel propio \(aria-modal\)/);
  });

  it("CajonDetalle: detecta una redefinición local y no el cierre </CajonDetalle>", () => {
    const redefine = new Map([["src/components/x.tsx", "export function CajonDetalle() {}"]]);
    expect(redefinicionesDeCajon(redefine)[0]).toMatch(/^src\/components\/x\.tsx:1: redefine CajonDetalle/);
    const cierre = new Map([["src/components/x.tsx", "</CajonDetalle>"]]);
    expect(redefinicionesDeCajon(cierre)).toEqual([]);
  });

  it("excepciones: reporta ruta, línea y alternativa; y una excepción sobrante", () => {
    const hallazgos = buscar("src/a.tsx", 'x\nclassName="text-white"', COLOR_LITERAL.patron);
    const nuevo = contrastar(COLOR_LITERAL, hallazgos, {});
    expect(nuevo).toHaveLength(1);
    expect(nuevo[0]).toMatch(/^src\/a\.tsx:2: color literal de Tailwind \(text-white\)/);
    expect(nuevo[0]).toMatch(/alternativa: usa un token de globals\.css/);

    expect(contrastar(COLOR_LITERAL, hallazgos, { "src/a.tsx": 1 })).toEqual([]);
    expect(contrastar(COLOR_LITERAL, [], { "src/a.tsx": 1 })[0]).toMatch(/excepción de color literal de Tailwind desactualizada, hay 0 y la lista dice 1/);
  });
});

describe("consistencia de diseño en src/ (docs/design/reglas.md)", () => {
  it("window.confirm solo aparece en las excepciones de deuda conocida", () => {
    expect(contrastar(CONFIRM_NATIVO, hallazgosDe(CONFIRM_NATIVO.patron), EXCEPCIONES_CONFIRM)).toEqual([]);
  });

  it("colores literales de Tailwind solo en marcas de terceros y deuda listada", () => {
    expect(contrastar(COLOR_LITERAL, hallazgosDe(COLOR_LITERAL.patron), EXCEPCIONES_COLOR)).toEqual([]);
  });

  it("CajonDetalle: los consumidores conocidos lo importan, no tienen panel propio y nadie lo redefine", () => {
    const errores = [
      ...Object.entries(CONSUMIDORES_CAJON).flatMap(([ruta, { usos }]) =>
        revisarConsumidorCajon(ruta, FUENTES.get(ruta), usos),
      ),
      ...redefinicionesDeCajon(FUENTES),
    ];
    expect(errores).toEqual([]);
  });
});
