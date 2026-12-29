import { describe, expect, it } from "vitest";
import {
  conversacionDeUrl,
  hashEsDePedido,
  pedidoDeHash,
  pedidoVisible,
  urlDeBandeja,
} from "@/lib/url-bandeja";

/** 103 — La dirección de la Bandeja. */

const BASE = "https://crm.test/inbox";

describe("103 — leer la dirección", () => {
  it("lee la conversación y el pedido", () => {
    expect(conversacionDeUrl("?vista=esperando&conversation=cv_1")).toBe("cv_1");
    expect(conversacionDeUrl("?conversation=")).toBeNull();
    expect(pedidoDeHash("#pedido=ord_AB12")).toBe("ord_AB12");
  });

  it("un hash malformado no es un pedido, pero sí es «de pedido»", () => {
    for (const hash of ["#pedido=", "#pedido=%", "#pedido=cv_1", "#pedido=ord_1/..", "#pedido"]) {
      expect(pedidoDeHash(hash)).toBeNull();
      expect(hashEsDePedido(hash)).toBe(true);
    }
    expect(hashEsDePedido("#otra=1")).toBe(false);
    expect(hashEsDePedido("")).toBe(false);
  });
});

describe("103 — escribir la dirección", () => {
  it("pone la conversación, conserva lo demás y quita contact", () => {
    expect(
      urlDeBandeja(`${BASE}?vista=esperando&contact=ct_1`, { conversacion: "cv_1", sinContacto: true })
    ).toBe("/inbox?vista=esperando&conversation=cv_1");
  });

  it("pone y quita el pedido sin tocar la búsqueda", () => {
    const con = urlDeBandeja(`${BASE}?conversation=cv_1`, { pedido: "ord_1" });
    expect(con).toBe("/inbox?conversation=cv_1#pedido=ord_1");
    expect(urlDeBandeja(`https://crm.test${con}`, { pedido: null })).toBe("/inbox?conversation=cv_1");
  });

  it("al cerrar quita ambos; un hash ajeno se respeta", () => {
    expect(urlDeBandeja(`${BASE}?conversation=cv_1#pedido=ord_1`, { conversacion: null, pedido: null })).toBe("/inbox");
    expect(urlDeBandeja(`${BASE}?conversation=cv_1#otra`, { pedido: null })).toBe("/inbox?conversation=cv_1#otra");
  });

  it("sin la llave no toca el pedido", () => {
    expect(urlDeBandeja(`${BASE}#pedido=ord_1`, { conversacion: "cv_1" })).toBe("/inbox?conversation=cv_1#pedido=ord_1");
  });
});

describe("103 — qué pedido va en la dirección", () => {
  it("solo con el panel abierto, en Pedidos y con un detalle", () => {
    const base = { panelAbierto: true, pestana: "pedidos", detalle: "ord_1" };
    expect(pedidoVisible(base)).toBe("ord_1");
    expect(pedidoVisible({ ...base, panelAbierto: false })).toBeNull();
    expect(pedidoVisible({ ...base, pestana: "detalles" })).toBeNull();
    expect(pedidoVisible({ ...base, detalle: null })).toBeNull();
  });
});
