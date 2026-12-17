import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Inventario: desactivar, reactivar y eliminar son solo de quien configura (owner o admin). */
const mocks = vi.hoisted(() => ({
  session: vi.fn(), permisoInventario: { valor: false }, actualizar: vi.fn(), borrar: vi.fn(), previa: vi.fn(), aplicar: vi.fn(),
}));

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: mocks.session,
}));
// El permiso «Cambiar precios e inventario» del Miembro lo enciende el propietario en Ajustes.
vi.mock("@/server/business", () => ({
  sesionPuede: async (s: { role: string }) => ["owner", "admin"].includes(s.role) || mocks.permisoInventario.valor,
}));
vi.mock("@/server/orders/flag", () => ({
  pedidosEnabled: () => true,
  pedidosDisabledResponse: () => new Response(null, { status: 404 }),
}));
vi.mock("@/server/orders/service", () => ({
  updateInventoryItem: mocks.actualizar,
  deleteInventoryItem: mocks.borrar,
}));
vi.mock("@/server/orders/inventario-csv", () => ({
  previsualizarImportacion: mocks.previa,
  aplicarImportacion: mocks.aplicar,
}));

import { PATCH, DELETE } from "@/app/api/inventory/[id]/route";
import { POST as previewPost } from "@/app/api/inventory/import/preview/route";
import { POST as applyPost } from "@/app/api/inventory/import/apply/route";
import {
  rechazoDeEliminar, rechazoDeImportar, rechazoDePatch, requiereAdminParaEliminar,
  requiereAdminParaImportar, requiereAdminParaPatch,
} from "@/server/orders/permisos";
import { OpcionesFila } from "@/components/inventory/menu-fila";
import { BarraSeleccion } from "@/components/inventory/barra-seleccion";
import { MenuTabla } from "@/components/inventory/menu-tabla";

const ctx = { params: Promise.resolve({ id: "it_1" }) };
const patch = (body: unknown) =>
  PATCH(new Request("http://localhost/api/inventory/it_1", {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), ctx);
const borrar = () => DELETE(new Request("http://localhost/api/inventory/it_1", { method: "DELETE" }), ctx);
const como = (role: string) => mocks.session.mockResolvedValue({ organizationId: "org_a", role });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permisoInventario.valor = false;
  como("member");
  mocks.actualizar.mockResolvedValue({ id: "it_1" });
  mocks.borrar.mockResolvedValue({ status: "deleted" });
});

describe("permisos puros", () => {
  it("la clave active exige administrador, sola o mezclada", () => {
    expect(requiereAdminParaPatch({ active: false })).toBe(true);
    expect(requiereAdminParaPatch({ active: true })).toBe(true);
    expect(requiereAdminParaPatch({ active: false, priceMinor: 10 })).toBe(true);
    expect(requiereAdminParaPatch({ priceMinor: 10 })).toBe(false);
    expect(requiereAdminParaPatch({ taxRateBps: null, minimumStock: 2 })).toBe(false);
    expect(requiereAdminParaEliminar()).toBe(true);
  });

  it("rechazos por rol", () => {
    expect(rechazoDePatch("member", { active: false })).toMatch(/administrador/);
    expect(rechazoDePatch("member", { priceMinor: 5 })).toBeNull();
    expect(rechazoDePatch("owner", { active: false, priceMinor: 5 })).toBeNull();
    expect(rechazoDePatch("admin", { active: true })).toBeNull();
    expect(rechazoDeEliminar("member")).toMatch(/eliminar/);
    expect(rechazoDeEliminar(undefined)).toMatch(/eliminar/);
    expect(rechazoDeEliminar("owner")).toBeNull();
    expect(rechazoDeEliminar("admin")).toBeNull();
  });
});

describe("PATCH /api/inventory/[id]", () => {
  it("un miembro recibe 403 al desactivar o reactivar y no se toca nada", async () => {
    for (const active of [false, true]) {
      const res = await patch({ active });
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("forbidden");
    }
    expect(mocks.actualizar).not.toHaveBeenCalled();
  });

  it("un PATCH mixto de un miembro se rechaza entero", async () => {
    expect((await patch({ active: false, priceMinor: 100 })).status).toBe(403);
    expect(mocks.actualizar).not.toHaveBeenCalled();
  });

  it("un miembro sin el permiso no cambia precio, IVA ni mínimo", async () => {
    expect((await patch({ priceMinor: 100, taxRateBps: 1600, minimumStock: 3 })).status).toBe(403);
    expect(mocks.actualizar).not.toHaveBeenCalled();
  });

  it("un miembro con el permiso sí edita precio, IVA y mínimo", async () => {
    mocks.permisoInventario.valor = true;
    expect((await patch({ priceMinor: 100, taxRateBps: 1600, minimumStock: 3 })).status).toBe(200);
    expect(mocks.actualizar).toHaveBeenCalledTimes(1);
  });

  it("la validación va antes del permiso: un cuerpo inválido es 422 aun para un miembro", async () => {
    expect((await patch({ active: "no" })).status).toBe(422);
  });

  it("owner y admin desactivan", async () => {
    for (const role of ["owner", "admin"]) {
      como(role);
      expect((await patch({ active: false })).status).toBe(200);
    }
    expect(mocks.actualizar).toHaveBeenCalledTimes(2);
  });
});

describe("DELETE /api/inventory/[id]", () => {
  it("un miembro recibe 403 y no se borra nada", async () => {
    const res = await borrar();
    expect(res.status).toBe(403);
    expect((await res.json()).error.message).toMatch(/eliminar/);
    expect(mocks.borrar).not.toHaveBeenCalled();
  });

  it("owner y admin eliminan", async () => {
    for (const role of ["owner", "admin"]) {
      como(role);
      expect((await borrar()).status).toBe(200);
    }
    expect(mocks.borrar).toHaveBeenCalledTimes(2);
  });
});

describe("importar CSV es solo de administrador", () => {
  const post = (handler: typeof previewPost, body: unknown) =>
    handler(new Request("http://localhost/api/inventory/import/x", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
  const cuerpo = { csv: "sku,nombre\nA,B" };

  it("regla pura", () => {
    expect(requiereAdminParaImportar()).toBe(true);
    expect(rechazoDeImportar("member")).toBe("Solo un administrador puede importar inventario");
    expect(rechazoDeImportar(undefined)).toMatch(/importar/);
    expect(rechazoDeImportar("owner")).toBeNull();
    expect(rechazoDeImportar("admin")).toBeNull();
  });

  it("un miembro recibe 403 en vista previa y aplicar, sin tocar nada", async () => {
    for (const h of [previewPost, applyPost]) {
      const res = await post(h, cuerpo);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error.code).toBe("forbidden");
      expect(json.error.message).toBe("Solo un administrador puede importar inventario");
    }
    expect(mocks.previa).not.toHaveBeenCalled();
    expect(mocks.aplicar).not.toHaveBeenCalled();
  });

  it("la validación del cuerpo va antes del permiso", async () => {
    expect((await post(previewPost, { nada: 1 })).status).toBe(422);
  });

  it("owner y admin pasan", async () => {
    mocks.previa.mockResolvedValue({ ok: true, resumen: {}, filas: [] });
    mocks.aplicar.mockResolvedValue({ ok: true, backupId: null, resumen: {}, filas: [] });
    for (const role of ["owner", "admin"]) {
      como(role);
      expect((await post(previewPost, cuerpo)).status).toBe(200);
      expect((await post(applyPost, cuerpo)).status).toBe(200);
    }
  });
});

describe("interfaz sin administrador", () => {
  const noop = () => {};
  const opciones = (puedeAdministrar: boolean, activo = true) => renderToStaticMarkup(
    createElement(OpcionesFila, {
      activo, puedeAdministrar, onEditar: noop, onAjustar: noop, onAlternarActivo: noop, onEliminar: noop,
    }));

  it("el menú de fila de un miembro solo trae Editar y Ajustar existencia", () => {
    const html = opciones(false);
    expect(html).toMatch(/Editar/);
    expect(html).toMatch(/Ajustar existencia/);
    expect(html).not.toMatch(/Desactivar|Reactivar|Eliminar|role="separator"/);
  });

  it("el administrador ve Desactivar/Reactivar y Eliminar", () => {
    expect(opciones(true)).toMatch(/Desactivar/);
    expect(opciones(true, false)).toMatch(/Reactivar/);
    expect(opciones(true)).toMatch(/Eliminar/);
  });

  it("el engranaje arranca cerrado y no trae la selección múltiple en el DOM", () => {
    const html = renderToStaticMarkup(createElement(MenuTabla, {
      esTabla: true, columnas: ["sku"], onColumna: noop, seleccionMultiple: false,
      onSeleccionMultiple: noop, onRecargar: noop, puedeAdministrar: false,
    }));
    expect(html).not.toMatch(/Selección múltiple/);
  });

  it("la barra de lote sigue siendo solo de administrador por construcción de la pantalla", () => {
    const html = renderToStaticMarkup(createElement(BarraSeleccion, {
      cantidad: 2, ocupado: false, onDesactivar: noop, onExportar: noop, onEliminar: noop, onCancelar: noop,
    }));
    expect(html).toMatch(/Desactivar/);
  });
});
