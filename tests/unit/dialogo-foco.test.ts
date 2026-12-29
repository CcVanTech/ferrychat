import { describe, expect, it } from "vitest";
import { ocultoPorPlegado } from "@/components/ui/dialogo-modal";

type Nodo = Parameters<typeof ocultoPorPlegado>[0];
const nodo = (tagName: string, parentElement: Nodo | null = null, open?: boolean): Nodo => ({ tagName, parentElement, open });

describe("foco del diálogo y <details>", () => {
  it("cerrado: solo su summary es enfocable", () => {
    const cerrado = nodo("DETAILS", null, false);
    expect(ocultoPorPlegado(nodo("SUMMARY", cerrado))).toBe(false);
    expect(ocultoPorPlegado(nodo("BUTTON", nodo("DIV", cerrado)))).toBe(true);
    expect(ocultoPorPlegado(nodo("SUMMARY", nodo("DETAILS", cerrado, true)))).toBe(true);
  });

  it("abierto o sin details: enfocable", () => {
    expect(ocultoPorPlegado(nodo("BUTTON", nodo("DETAILS", null, true)))).toBe(false);
    expect(ocultoPorPlegado(nodo("BUTTON", nodo("DIV")))).toBe(false);
  });
});
