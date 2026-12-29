import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EditorPermisos } from "@/components/settings/editor-permisos";

/** 123 — «Cambiado», «Excepción» y «Se apaga con…» son texto bajo el nombre, sin cápsula. */
describe("marca de una fila del editor de permisos", () => {
  it.each(["Cambiado", "Excepción", "Se apaga con «Ver pedidos»"])("«%s» es texto de 12 px sin borde", (marca) => {
    const html = renderToStaticMarkup(
      createElement(EditorPermisos, {
        admite: (p) => p === "pedidos.operar",
        abiertaAlInicio: () => true,
        encendido: () => false,
        fila: () => ({ nota: null, marca, interruptor: null }),
        onCambiar: () => {},
        ocupado: false,
      })
    );
    expect(html).toContain(`<span class="block text-xs font-semibold text-brand-text">${marca}</span>`);
  });
});
