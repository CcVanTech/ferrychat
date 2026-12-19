import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { acotar, leerEntero, Stepper } from "@/components/ui/stepper";
import { alternarValor, ChipFiltro, GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { indicePaso, PistaProgreso } from "@/components/ui/pista-progreso";
import { SeccionPlegable, leerPlegado } from "@/components/ui/seccion-plegable";
import { clasePestana, Pestanas } from "@/components/ui/pestanas";
import { ConfirmDialog as ViejoDialogo } from "@/components/orders/confirm-dialog";
import { AvisoDeshacer as ViejoAviso, DURACION_DESHACER_MS } from "@/components/orders/aviso-deshacer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";

// Los componentes tienen props distintas: se dibujan por una firma laxa.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = (c: any, p: object, ...k: unknown[]) =>
  renderToStaticMarkup(createElement(c, p, ...(k as never[])));

describe("Stepper", () => {
  it("acota y lee enteros", () => {
    expect(acotar(9, 1, 5)).toBe(5);
    expect(acotar(-3, 1, 5)).toBe(1);
    expect(acotar(7, 0)).toBe(7);
    expect(leerEntero(" 12 ")).toBe(12);
    expect(leerEntero("")).toBeNull();
    expect(leerEntero("1.5")).toBeNull();
    expect(leerEntero("abc")).toBeNull();
  });
  it("deshabilita + en el tope y muestra «Máx.»", () => {
    const html = h(Stepper, { valor: 5, max: 5, min: 1, etiqueta: "Cantidad", onCambio: () => {} });
    expect(html).toContain("Máx. 5");
    expect(html).toMatch(/aria-label="Agregar uno: Cantidad"[^>]*disabled|disabled=""[^>]*aria-label="Agregar uno/);
    expect(html).toContain('aria-label="Cantidad"');
  });
  it("sin tope no hay pista y − se apaga en el mínimo", () => {
    const html = h(Stepper, { valor: 1, min: 1, etiqueta: "Cantidad", onCambio: () => {} });
    expect(html).not.toContain("Máx.");
    expect(html).toMatch(/Quitar uno: Cantidad"[^>]*disabled|disabled=""[^>]*Quitar uno/);
  });
});

describe("SeccionPlegable", () => {
  it("plegada: aria-expanded=false, cuerpo inert y oculto", () => {
    const html = h(SeccionPlegable, { titulo: "Notas", resumen: "2 notas" }, "cuerpo");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("inert");
    expect(html).toContain("2 notas");
    expect(html).toMatch(/aria-controls="([^"]+)"[\s\S]*id="\1"/);
  });
  it("defaultOpen abre", () => {
    const html = h(SeccionPlegable, { titulo: "Notas", defaultOpen: true }, "x");
    expect(html).toContain('aria-expanded="true"');
    expect(html).not.toContain("inert");
  });
  it("sin sessionStorage no falla", () => {
    expect(leerPlegado("a")).toBeNull();
    expect(leerPlegado(undefined)).toBeNull();
  });
});

describe("ChipFiltro", () => {
  it("alterna valores sin mutar", () => {
    const a = ["x"];
    expect(alternarValor(a, "y")).toEqual(["x", "y"]);
    expect(alternarValor(a, "x")).toEqual([]);
    expect(a).toEqual(["x"]);
  });
  it("aria-pressed y ✓ solo si está marcado", () => {
    const on = h(ChipFiltro, { marcado: true, onClick: () => {} }, "Ferretería");
    const off = h(ChipFiltro, { marcado: false, onClick: () => {} }, "Ferretería");
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain("<svg");
    expect(off).toContain('aria-pressed="false"');
    expect(off).not.toContain("<svg");
  });
  it("grupo múltiple marca varios", () => {
    const html = h(GrupoChipsFiltro, {
      etiqueta: "Categorías", multiple: true, valor: ["a", "b"], onCambio: () => {},
      opciones: [{ valor: "a", etiqueta: "A" }, { valor: "b", etiqueta: "B" }, { valor: "c", etiqueta: "C" }],
    });
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(html).toContain('role="group"');
  });
});

describe("PistaProgreso", () => {
  const pasos = [{ id: "a", etiqueta: "Borrador" }, { id: "b", etiqueta: "Confirmado" }, { id: "c", etiqueta: "Entregado" }];
  it("marca el paso actual", () => {
    expect(indicePaso(pasos, "b")).toBe(1);
    const html = h(PistaProgreso, { pasos, actual: "b", etiqueta: "Progreso" });
    expect(html).toContain("<ol");
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toContain("(completado)");
  });
  it("cancelado: ningún paso actual y aviso en texto", () => {
    const html = h(PistaProgreso, { pasos, actual: "b", cancelado: true, etiqueta: "Progreso" });
    expect(html).not.toContain("aria-current");
    expect(html).toContain("Cancelado");
  });
});

describe("Pestanas", () => {
  const base = [
    { id: "a", etiqueta: "Detalles", contenido: "A" },
    { id: "b", etiqueta: "Pedidos", contenido: "B", alerta: true },
  ];
  it("alerta: punto aria-hidden + texto para lectores", () => {
    const html = h(Pestanas, { pestanas: base, activa: "a", onCambio: () => {}, etiqueta: "Panel" });
    expect(html).toContain(", requiere acción");
    expect(html.match(/h-2 w-2/g)).toHaveLength(1);
  });
  it("la variante por defecto no cambia y la subrayada usa 44 px y 3 px", () => {
    expect(clasePestana("pildora", true)).toContain("h-9");
    expect(clasePestana("subrayada", true)).toContain("min-h-11");
    expect(clasePestana("subrayada", true)).toContain("border-b-[3px]");
    const html = h(Pestanas, { pestanas: base, activa: "a", onCambio: () => {}, etiqueta: "Panel", variante: "subrayada" });
    expect(html).not.toContain("rounded-full border bg-muted");
  });
});

describe("Movidos a ui/", () => {
  it("la ruta antigua re-exporta lo mismo", () => {
    expect(ViejoDialogo).toBe(ConfirmDialog);
    expect(ViejoAviso).toBe(AvisoDeshacer);
    expect(DURACION_DESHACER_MS).toBe(10_000);
  });
});

describe("Stepper compacto: ancho explícito (prop `llenar`)", () => {
  const stepper = readFileSync(join(process.cwd(), "src/components/ui/stepper.tsx"), "utf8");
  const compacto = stepper;

  it("sin `llenar` el campo es fijo (w-14 flex-none) y con `llenar` crece (w-auto flex-1)", () => {
    expect(compacto).toMatch(/llenar \? "w-auto flex-1" : "w-14 flex-none"/);
    expect(compacto).toMatch(/llenar \? "w-full" : "shrink-0"/);
    expect(stepper).toMatch(/llenar = false/);
  });

  it("render: sin `llenar` el campo no lleva clases de crecimiento; con `llenar` sí", () => {
    const html = (llenar?: boolean) => renderToStaticMarkup(createElement(Stepper, { compacto: true, llenar, valor: 3, etiqueta: "a", onCambio: () => {} }));
    const sin = html();
    expect(sin).toContain("w-14 flex-none");
    expect(sin).not.toContain("flex-1");
    expect(sin).not.toMatch(/w-full/);
    const con = html(true);
    expect(con).toContain("w-auto flex-1");
    expect(con).toContain("w-full");
    expect(con).not.toContain("w-14");
  });

  it("el campo no depende de ningún ancestro `w-full`", () => {
    expect(compacto).not.toContain("[.w-full_&]");
    expect(compacto).not.toContain("[.w-full>&]");
  });

  it("ningún archivo de src/ usa selectores por ancestro `.w-full`", () => {
    const hallados: string[] = [];
    const recorrer = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const ruta = join(dir, e.name);
        if (e.isDirectory()) recorrer(ruta);
        else if (/\.(tsx?|css)$/.test(e.name) && /\[\.w-full[_>]/.test(readFileSync(ruta, "utf8"))) hallados.push(ruta);
      }
    };
    recorrer(join(process.cwd(), "src"));
    expect(hallados).toEqual([]);
  });
});
