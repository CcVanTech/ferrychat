import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { alcanceMenu, registroMenuPedido, registroVigente, type RegistroPedidoAbierto } from "@/lib/pedido-abierto-menu";
import { ESTADOS_PEDIDO, puedeCancelar } from "@/lib/pedidos-ui";

const reg = (o: Partial<RegistroPedidoAbierto> = {}): RegistroPedidoAbierto => ({
  contactId: "ct_1", orderId: "ord_d9qjba4p", folio: "PED-D9QJBA4P", deshabilitado: false, onCancelar: () => {}, ...o,
});

describe("registro del pedido abierto para el menú ⋮", () => {
  it("solo se ofrece si el pedido está cargado y su estado permite cancelar", () => {
    for (const estado of ESTADOS_PEDIDO) {
      const r = registroMenuPedido({ id: "ord_d9qjba4p", estado, deshabilitado: false, onCancelar: () => {} });
      expect(r !== null).toBe(puedeCancelar(estado));
    }
    expect(registroMenuPedido({ id: "ord_x", estado: undefined, deshabilitado: false, onCancelar: () => {} })).toBeNull();
  });
  it("lleva el folio completo y correcto, y refleja una petición en curso", () => {
    const onCancelar = vi.fn();
    const r = registroMenuPedido({ id: "ord_d9qjba4p", estado: "confirmado", deshabilitado: true, onCancelar })!;
    expect(r.folio).toBe("PED-D9QJBA4P");
    expect(r.deshabilitado).toBe(true);
    r.onCancelar();
    expect(onCancelar).toHaveBeenCalledTimes(1);
  });
  it("un pedido entregado o cancelado no ofrece cancelar", () => {
    for (const estado of ["entregado", "cancelado"] as const) {
      expect(registroMenuPedido({ id: "ord_a", estado, deshabilitado: false, onCancelar: () => {} })).toBeNull();
    }
  });
});

describe("vigencia y alcance", () => {
  it("vale solo para su contacto y con la pestaña Pedidos a la vista", () => {
    expect(registroVigente(reg(), "ct_1", "pedidos")).not.toBeNull();
    expect(registroVigente(reg(), "ct_2", "pedidos")).toBeNull();
    expect(registroVigente(reg(), "ct_1", "detalles")).toBeNull();
    expect(registroVigente(null, "ct_1", "pedidos")).toBeNull();
  });
  it("el alcance cambia con contacto, pestaña y pedido (el menú abierto se cierra)", () => {
    const base = alcanceMenu("ct_1", "pedidos", reg());
    expect(alcanceMenu("ct_2", "pedidos", reg())).not.toBe(base);
    expect(alcanceMenu("ct_1", "detalles", reg())).not.toBe(base);
    expect(alcanceMenu("ct_1", "pedidos", reg({ orderId: "ord_otro" }))).not.toBe(base);
    expect(alcanceMenu("ct_1", "pedidos", null)).not.toBe(base);
    expect(alcanceMenu("ct_1", "pedidos", reg())).toBe(base);
  });
});

describe("cableado (guardarraíles de fuente)", () => {
  const leer = (p: string) => readFileSync(p, "utf8");
  const detalle = leer("src/components/inbox/panel-pedidos-detalle.tsx");
  const panel = leer("src/components/inbox/contact-panel.tsx");
  it("el detalle ya no tiene el icono rojo de cancelar y retira su registro al desmontar", () => {
    expect(detalle).not.toContain('aria-label="Cancelar pedido"');
    expect(detalle).toMatch(/return \(\) => registroRef\.current\?\.\(null\)/);
  });
  it("encabezado: navegación propia, chip de estado junto al folio y «Estado del pedido» dentro del scroll (082)", () => {
    expect(detalle).toContain("Volver a la lista");
    expect(detalle).toContain("Estado del pedido");
    expect(detalle).toMatch(/\{estado && <StatusChip tono=\{TONO_ESTADO\[estado\]\} className="ml-auto">/); // punto + etiqueta, a la derecha
    expect(detalle).toContain("ml-auto");
    // «Estado del pedido» ya no vive en el bloque fijo `shrink-0` de la cabecera.
    expect(detalle).toContain('<div className="shrink-0">{cabecera}</div>');
  });
  it("el menú ⋮ del panel es el único y agrupa el pedido con su folio", () => {
    expect(panel).toContain("Cancelar pedido…");
    expect(panel).toMatch(/grupo: `Pedido \$\{pedidoVigente\.folio\}`/);
    expect(panel).toContain("registroVigente(pedidoAbierto, contactId, pestana)");
  });
});
