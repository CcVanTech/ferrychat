import { describe, expect, it } from "vitest";
import {
  accionesDeBarra, DIALOGO_VOLVER_BORRADOR, etiquetaAccion, textoSoloLectura, TEXTO_SOLO_LECTURA, type EstadoPedido,
} from "@/lib/pedidos-ui";

describe("volver a borrador: acciones por estado", () => {
  it("solo confirmado ofrece «volver a borrador»", () => {
    const estados: EstadoPedido[] = ["borrador", "confirmado", "preparando", "entregado", "cancelado"];
    const conAccion = estados.filter((e) => {
      const a = accionesDeBarra(e);
      return a.primaria === "volver_borrador" || a.secundaria === "volver_borrador";
    });
    expect(conAccion).toEqual(["confirmado"]);
    expect(accionesDeBarra("confirmado")).toEqual({ primaria: "preparando", secundaria: "volver_borrador" });
  });

  it("la pista de solo lectura de un confirmado manda a volver a borrador", () => {
    expect(textoSoloLectura("confirmado")).toBe("Para cambiarlos, vuelve a borrador");
    expect(textoSoloLectura("preparando")).toBe(TEXTO_SOLO_LECTURA);
    expect(textoSoloLectura("cancelado")).toBe(TEXTO_SOLO_LECTURA);
  });

  it("textos del diálogo y del botón", () => {
    expect(DIALOGO_VOLVER_BORRADOR.titulo).toBe("¿Volver el pedido a borrador?");
    expect(DIALOGO_VOLVER_BORRADOR.texto).toContain("Se devuelve el stock");
    expect(DIALOGO_VOLVER_BORRADOR.texto).toContain("Tendrás que confirmarlo de nuevo.");
    expect(DIALOGO_VOLVER_BORRADOR.confirmar).toBe("Volver a borrador");
    expect(DIALOGO_VOLVER_BORRADOR.cancelar).toBe("Cancelar");
    expect(DIALOGO_VOLVER_BORRADOR.ocupado).toBe("Volviendo a borrador…");
    expect(DIALOGO_VOLVER_BORRADOR.conflicto).toBe("El pedido ya cambió de estado; se actualizó la vista.");
    expect(etiquetaAccion("volver_borrador", true)).toBe(DIALOGO_VOLVER_BORRADOR.ocupado);
  });
});
