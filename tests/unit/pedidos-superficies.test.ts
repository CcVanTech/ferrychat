import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { altaManualLista, telefonoConCodigoDePais } from "@/lib/contacto-manual";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

describe("080 — alta manual de contacto (reglas compartidas)", () => {
  it("exige nombre y teléfono con código de país (11 dígitos o más)", () => {
    expect(telefonoConCodigoDePais("52 555 000 1234")).toBe(true);
    expect(telefonoConCodigoDePais("555 000 1234")).toBe(false);
    expect(altaManualLista("  ", "52 555 000 1234")).toBe(false);
    expect(altaManualLista("Ana", "5215550001234")).toBe(true);
  });
});

describe("080 — Pedidos y Contactos comparten el formulario y el detalle de la Bandeja", () => {
  const ordenes = fuente("src/components/orders/orders-client.tsx");
  const nuevoGlobal = fuente("src/components/orders/nuevo-pedido-global.tsx");
  const deContacto = fuente("src/components/orders/pedidos-de-contacto.tsx");

  it("Pedidos usa el detalle editable de la Bandeja sin cabecera duplicada y con «Nuevo pedido»", () => {
    expect(ordenes).toContain("PanelPedidosDetalle");
    expect(ordenes).toContain("sinCabecera");
    expect(ordenes.match(/Nuevo pedido/g)!.length).toBeGreaterThanOrEqual(2); // encabezado y vacío
  });

  it("el formulario compartido es PanelPedidosNuevo y no manda conversación", () => {
    expect(nuevoGlobal).toContain("PanelPedidosNuevo");
    for (const f of [nuevoGlobal, deContacto]) expect(f).not.toContain("conversationId");
    expect(ordenes).not.toMatch(/repetirPedido\(\{[^}]*conversationId/);
  });

  it("ninguna superficie inventa la moneda del negocio", () => {
    for (const ruta of [
      "src/components/inbox/panel-pedidos.tsx",
      "src/components/inbox/panel-pedidos-detalle.tsx",
      "src/components/inbox/panel-pedidos-nuevo.tsx",
      "src/components/orders/orders-client.tsx",
      "src/components/orders/nuevo-pedido-global.tsx",
    ]) {
      const f = fuente(ruta);
      expect(f, ruta).not.toContain("DEFAULT_CURRENCY");
      expect(f, ruta).not.toMatch(/"MXN"/);
    }
  });

  it("Contactos solo muestra pedidos con la bandera y la Bandeja sigue ligando su conversación", () => {
    expect(fuente("src/app/(app)/contacts/page.tsx")).toContain('pedidosEnabled() && permite(session, "pedidos.ver")');
    const cc = fuente("src/components/contacts/contacts-client.tsx");
    expect(cc).toContain("pedidos || consentimiento.ver");
    expect(cc).toContain("pedidos: pedidos");
    const menu = fuente("src/components/contacts/menu-contacto.tsx");
    expect(menu).toContain("const pedidos = acciones.pedidos && acciones.onPedidos");
    expect(menu).toMatch(/\{pedidos && \([\s\S]*?Pedidos del cliente/);
    const ficha = fuente("src/components/contacts/contacto-panel.tsx");
    expect(ficha).toContain("!pedidos ? detalles : <Pestanas");
    expect(ficha).toContain("{pedidos && <DireccionesContacto");
    expect(fuente("src/components/inbox/contact-panel.tsx")).toContain("conversationId={conversation.id}");
  });
});
