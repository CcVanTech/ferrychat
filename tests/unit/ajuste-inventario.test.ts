import { describe, expect, it } from "vitest";
import {
  MOTIVOS_AJUSTE, calcularAjuste, motivoParaEnviar, motivoPorDefecto, textoBoton, textoVistaPrevia,
} from "@/lib/ajuste-inventario";

describe("080 — cálculo del ajuste de existencia", () => {
  it("agregar suma la cantidad absoluta", () => {
    expect(calcularAjuste("agregar", "5", 3)).toEqual({ ok: true, delta: 5, despues: 8, cantidad: 5 });
  });

  it("quitar resta y no deja pasar de la existencia", () => {
    expect(calcularAjuste("quitar", "3", 3)).toEqual({ ok: true, delta: -3, despues: 0, cantidad: 3 });
    const r = calcularAjuste("quitar", "4", 3);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain("3");
  });

  it("fijar calcula el delta contra la existencia y acepta cero", () => {
    expect(calcularAjuste("fijar", "12", 3)).toEqual({ ok: true, delta: 9, despues: 12, cantidad: 12 });
    expect(calcularAjuste("fijar", "0", 3)).toEqual({ ok: true, delta: -3, despues: 0, cantidad: 0 });
  });

  it("fijar la misma existencia no es un ajuste", () => {
    expect(calcularAjuste("fijar", "3", 3).ok).toBe(false);
  });

  it("rechaza vacío, cero (salvo fijar), negativos, decimales y texto", () => {
    for (const t of ["", "  ", "0", "-5", "2.5", "abc", "1e3", "+4"]) {
      expect(calcularAjuste("agregar", t, 3).ok).toBe(false);
      expect(calcularAjuste("quitar", t, 3).ok).toBe(false);
    }
    expect(calcularAjuste("fijar", "-1", 3).ok).toBe(false);
    expect(calcularAjuste("fijar", "", 3).ok).toBe(false);
    expect(calcularAjuste("agregar", "99999999999", 3).ok).toBe(false);
  });

  it("nunca produce existencia negativa", () => {
    for (const modo of ["agregar", "quitar", "fijar"] as const) {
      for (const t of ["0", "1", "3", "4", "100"]) {
        const r = calcularAjuste(modo, t, 3);
        if (r.ok) expect(r.despues).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("080 — motivos del ajuste", () => {
  it("preselecciona según el modo", () => {
    expect(motivoPorDefecto("agregar")).toBe("Compra");
    expect(motivoPorDefecto("quitar")).toBe("Venta manual");
    expect(motivoPorDefecto("fijar")).toBe("Conteo físico");
  });

  it("ofrece alternativas razonables en cada modo", () => {
    for (const modo of ["agregar", "quitar", "fijar"] as const) {
      expect(MOTIVOS_AJUSTE[modo]).toContain("Otro");
      expect(MOTIVOS_AJUSTE[modo].length).toBeGreaterThan(2);
    }
    expect(MOTIVOS_AJUSTE.quitar).toEqual(expect.arrayContaining(["Devolución", "Daño", "Merma"]));
  });

  it("une motivo y nota, y nunca envía vacío", () => {
    expect(motivoParaEnviar("Compra", "")).toBe("Compra");
    expect(motivoParaEnviar("Compra", "  factura 12 ")).toBe("Compra: factura 12");
    expect(motivoParaEnviar("", "")).toBe("Otro");
    expect(motivoParaEnviar("Otro", "x".repeat(400)).length).toBe(300);
  });
});

describe("080 — textos de la vista previa y del botón", () => {
  it("vista previa de agregar y quitar", () => {
    expect(textoVistaPrevia("agregar", 3, calcularAjuste("agregar", "5", 3))).toBe("Existencia 3 → 8");
    expect(textoVistaPrevia("quitar", 8, calcularAjuste("quitar", "5", 8))).toBe("Existencia 8 → 3");
  });

  it("vista previa de fijar enseña el ajuste con signo", () => {
    expect(textoVistaPrevia("fijar", 3, calcularAjuste("fijar", "12", 3))).toBe("Existencia 3 → 12 (ajuste +9)");
    expect(textoVistaPrevia("fijar", 10, calcularAjuste("fijar", "4", 10))).toBe("Existencia 10 → 4 (ajuste -6)");
  });

  it("sin cantidad válida no hay vista previa", () => {
    expect(textoVistaPrevia("quitar", 3, calcularAjuste("quitar", "9", 3))).toBeNull();
  });

  it("el botón dice la acción y la cantidad", () => {
    expect(textoBoton("agregar", calcularAjuste("agregar", "5", 3))).toBe("Agregar 5");
    expect(textoBoton("quitar", calcularAjuste("quitar", "2", 3))).toBe("Quitar 2");
    expect(textoBoton("fijar", calcularAjuste("fijar", "12", 3))).toBe("Fijar en 12");
    expect(textoBoton("agregar", calcularAjuste("agregar", "", 3))).toBe("Agregar");
    expect(textoBoton("fijar", calcularAjuste("fijar", "", 3))).toBe("Fijar existencia");
  });
});
