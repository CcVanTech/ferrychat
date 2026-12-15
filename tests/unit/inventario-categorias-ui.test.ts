import { describe, expect, it } from "vitest";
import {
  DESTINO_SIN_CATEGORIA, destinosDeEliminacion, mensajeErrorCategoria, mensajeErrorCategoriaArticulo,
  mismoOrden, moveToParaApi, moverCategoria, opcionesCategoriaArticulo, ordenarCategoriasPor,
  puedeConfirmarEliminar, reordenarPorArrastre, textoEliminar, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";

const cat = (id: string, over: Partial<CategoriaDto> = {}): CategoriaDto => ({
  id, name: id.toUpperCase(), position: 0, active: true, icon: null, itemCount: 0, ...over,
});

describe("categorías — orden", () => {
  it("sube y baja una posición; en el borde no cambia nada", () => {
    expect(moverCategoria(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moverCategoria(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moverCategoria(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moverCategoria(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(moverCategoria(["a", "b"], "z", 1)).toEqual(["a", "b"]);
  });

  it("no muta la lista original y conserva todos los ids (lo que el PUT exige)", () => {
    const original = ["a", "b", "c", "d"];
    const nueva = moverCategoria(original, "d", -1);
    expect(original).toEqual(["a", "b", "c", "d"]);
    expect([...nueva].sort()).toEqual([...original].sort());
    expect(new Set(nueva).size).toBe(original.length);
  });

  it("arrastrar: suelta sobre otra y toma su lugar; sobre sí misma o fuera no cambia", () => {
    expect(reordenarPorArrastre(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(reordenarPorArrastre(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(reordenarPorArrastre(["a", "b", "c"], "b", "b")).toEqual(["a", "b", "c"]);
    expect(reordenarPorArrastre(["a", "b", "c"], "b", null)).toEqual(["a", "b", "c"]);
    expect(reordenarPorArrastre(["a", "b", "c"], "x", "a")).toEqual(["a", "b", "c"]);
  });

  it("mismoOrden y ordenarCategoriasPor", () => {
    expect(mismoOrden(["a", "b"], ["a", "b"])).toBe(true);
    expect(mismoOrden(["a", "b"], ["b", "a"])).toBe(false);
    expect(ordenarCategoriasPor([cat("a"), cat("b"), cat("c")], ["c", "a"]).map((c) => c.id)).toEqual(["c", "a", "b"]);
  });
});

describe("categorías — eliminar", () => {
  it("con artículos exige destino; sin artículos no", () => {
    expect(puedeConfirmarEliminar(0, "")).toBe(true);
    expect(puedeConfirmarEliminar(3, "")).toBe(false);
    expect(puedeConfirmarEliminar(3, "  ")).toBe(false);
    expect(puedeConfirmarEliminar(3, "icat_x")).toBe(true);
    expect(puedeConfirmarEliminar(3, DESTINO_SIN_CATEGORIA)).toBe(true);
  });

  it("moveTo solo viaja cuando hay artículos que mover", () => {
    expect(moveToParaApi(0, "icat_x")).toBeUndefined();
    expect(moveToParaApi(2, "")).toBeUndefined();
    expect(moveToParaApi(2, "none")).toBe("none");
    expect(moveToParaApi(2, "icat_x")).toBe("icat_x");
  });

  it("los destinos son otras categorías activas y «Sin categoría»", () => {
    const todas = [cat("a"), cat("b", { active: false }), cat("c")];
    expect(destinosDeEliminacion(todas, "a")).toEqual([
      { valor: "c", etiqueta: "C" },
      { valor: "none", etiqueta: "Sin categoría" },
    ]);
  });

  it("el texto dice cuántos artículos hay", () => {
    expect(textoEliminar("Eléctrico", 0)).toContain("sin más");
    expect(textoEliminar("Eléctrico", 1)).toContain("1 artículo.");
    expect(textoEliminar("Eléctrico", 12)).toContain("12 artículos");
  });
});

describe("categorías — mensajes y selector", () => {
  it("errores tipados en español", () => {
    expect(mensajeErrorCategoria(409, "categoria_existe")).toMatch(/Ya existe/);
    expect(mensajeErrorCategoria(422, "icono_invalido")).toMatch(/ícono/);
    expect(mensajeErrorCategoria(409, "categoria_con_articulos")).toMatch(/artículos/);
    expect(mensajeErrorCategoria(409, "conflicto")).toMatch(/Intenta de nuevo/);
    expect(mensajeErrorCategoria(500, null)).toMatch(/No se pudo/);
    expect(mensajeErrorCategoria(403, null)).toMatch(/administrador/);
    expect(mensajeErrorCategoriaArticulo("categoria_invalida")).toMatch(/ya no existe/);
    expect(mensajeErrorCategoriaArticulo("categoria_inactiva")).toMatch(/inactiva/);
    expect(mensajeErrorCategoriaArticulo("otro")).toBeNull();
  });

  it("el selector del artículo: activas + la actual aunque esté inactiva", () => {
    const todas = [cat("a"), cat("b", { active: false }), cat("c", { active: false })];
    expect(opcionesCategoriaArticulo(todas, null).map((o) => o.valor)).toEqual(["a"]);
    const conActual = opcionesCategoriaArticulo(todas, "b");
    expect(conActual.map((o) => o.valor)).toEqual(["a", "b"]);
    expect(conActual[1]?.etiqueta).toBe("B (inactiva)");
  });
});
