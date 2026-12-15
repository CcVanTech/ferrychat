import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Categorias } from "@/components/inventory/categorias";
import type { CategoriaDto } from "@/lib/inventario-categorias-ui";

const CATS: CategoriaDto[] = [
  { id: "icat_1", name: "Eléctrico", position: 0, active: true, icon: "plug-zap", itemCount: 4 },
  { id: "icat_2", name: "Pintura", position: 1, active: false, icon: null, itemCount: 1 },
];

const pintar = (props: Partial<Parameters<typeof Categorias>[0]>) =>
  renderToStaticMarkup(createElement(Categorias, {
    categorias: CATS, sinCategoria: 3, estado: "ok", puedeAdministrar: false,
    onRecargar: () => {}, onMensaje: () => {}, ...props,
  }));

describe("pestaña Categorías — permisos", () => {
  it("un no administrador ve lista, conteos y «Sin categoría», sin controles de gestión", () => {
    const h = pintar({ puedeAdministrar: false });
    expect(h).toContain("Eléctrico");
    expect(h).toContain("4 artículos");
    expect(h).toContain("1 artículo");
    expect(h).toContain("Inactiva");
    expect(h).toContain("Sin categoría");
    expect(h).toContain("3 artículos");
    for (const prohibido of ["Nueva categoría", "Opciones de", "Subir ", "Bajar ", "Arrastrar", "sortable"]) {
      expect(h).not.toContain(prohibido);
    }
  });

  it("un administrador recibe crear, orden, arrastre y menú «⋯»", () => {
    const h = pintar({ puedeAdministrar: true });
    expect(h).toContain("Nueva categoría");
    expect(h).toContain('aria-label="Subir Eléctrico"');
    expect(h).toContain('aria-label="Bajar Pintura"');
    expect(h).toContain("Arrastrar Eléctrico");
    expect(h).toContain('aria-label="Opciones de Pintura"');
  });

  it("Subir de la primera y Bajar de la última van deshabilitados", () => {
    const h = pintar({ puedeAdministrar: true });
    expect(h).toMatch(/aria-label="Subir Eléctrico"[^>]*disabled|disabled=""[^>]*aria-label="Subir Eléctrico"/);
    expect(h).toMatch(/aria-label="Bajar Pintura"[^>]*disabled|disabled=""[^>]*aria-label="Bajar Pintura"/);
  });
});

describe("pestaña Categorías — estados", () => {
  it("vacío: CTA solo para quien puede", () => {
    expect(pintar({ categorias: [], puedeAdministrar: true })).toContain("Aún no hay categorías");
    expect(pintar({ categorias: [], puedeAdministrar: true })).toContain("Nueva categoría");
    const miembro = pintar({ categorias: [], puedeAdministrar: false });
    expect(miembro).toContain("Aún no hay categorías");
    expect(miembro).not.toContain("Nueva categoría");
  });

  it("error con reintento y carga con estado accesible", () => {
    const e = pintar({ estado: "error" });
    expect(e).toContain("No se pudieron cargar las categorías");
    expect(e).toContain("Reintentar");
    expect(pintar({ estado: "cargando" })).toContain("Cargando categorías");
  });

  it("anuncia el conteo con aria-live", () => {
    expect(pintar({})).toMatch(/aria-live="polite"[^>]*>2 categorías/);
  });
});

import { ContenidoFiltros } from "@/components/inventory/panel-filtros";
import { FILTROS_INICIALES, contarFacetas } from "@/lib/inventario-filtros";

describe("panel de filtros — sección «Categoría»", () => {
  const conteos = contarFacetas([{
    name: "A", sku: "A", stock: 1, minimumStock: 0, active: true, priceMinor: 1, taxRateBps: null,
    updatedAt: "2026-01-01T00:00:00Z", categoryId: "icat_1",
  }], FILTROS_INICIALES, new Date("2026-02-01T00:00:00Z"));
  const panel = (categorias: Parameters<typeof ContenidoFiltros>[0]["categorias"]) =>
    renderToStaticMarkup(createElement(ContenidoFiltros, {
      filtros: FILTROS_INICIALES, conteos, moneda: "MXN", onCambio: () => {}, onFecha: () => {}, categorias,
    }));

  it("muestra casillas con conteo y «Sin categoría»", () => {
    const h = panel([{ id: "icat_1", name: "Eléctrico", active: true }, { id: "icat_2", name: "Viejo", active: false }]);
    expect(h).toContain("Categoría");
    expect(h).toContain("Eléctrico");
    expect(h).toContain("(1)");
    expect(h).toContain("Viejo");
    expect(h).toContain("(inactiva)");
    expect(h).toContain("Sin categoría");
  });

  it("si las categorías no cargaron, la sección no aparece y el resto sí", () => {
    const h = panel(null);
    expect(h).not.toContain("Sin categoría");
    expect(h).toContain("Disponibilidad");
  });
});
