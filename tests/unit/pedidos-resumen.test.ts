import { describe, expect, it } from "vitest";
import {
  folioPedido, idAperturaDirecta, minipista, pedidosActuales, resumenPedidos, textoLinea2,
  type PedidoListado,
} from "@/lib/pedidos-ui";

const AHORA = new Date("2026-03-10T15:00:00");
const fmt = (c: number, m: string) => `${m} ${(c / 100).toFixed(2)}`;
const ped = (id: string, status: string, extra: Partial<PedidoListado> = {}): PedidoListado => ({
  id, status, totalMinor: 10_000, currency: "MXN", createdAt: "2026-03-10T09:00:00", deliveryType: "retiro", ...extra,
});

describe("minipista", () => {
  it("enciende hasta el paso actual", () => {
    expect(minipista("borrador")).toMatchObject({ encendidos: [true, false, false, false], paso: 1, texto: "paso 1 de 4" });
    expect(minipista("preparando").encendidos).toEqual([true, true, true, false]);
    expect(minipista("entregado")).toMatchObject({ paso: 4, texto: "paso 4 de 4" });
  });
  it("cancelado no enciende nada", () => {
    expect(minipista("cancelado")).toMatchObject({ encendidos: [false, false, false, false], paso: 0, texto: "cancelado" });
  });
});

describe("resumenPedidos", () => {
  it("vacío sin pedidos contables", () => {
    expect(resumenPedidos([], AHORA, fmt)).toBe("");
    expect(resumenPedidos([ped("ord_a", "cancelado")], AHORA, fmt)).toBe("");
  });
  it("cuenta no cancelados, suma lo confirmado y dice cuándo fue el último", () => {
    const r = resumenPedidos([
      ped("ord_a", "confirmado", { totalMinor: 50_000 }),
      ped("ord_b", "entregado", { totalMinor: 25_000, createdAt: "2026-03-05T09:00:00" }),
      ped("ord_c", "borrador", { totalMinor: 99_999 }),
      ped("ord_d", "cancelado", { totalMinor: 77_777 }),
    ], AHORA, fmt);
    expect(r).toBe("3 pedidos · MXN 750.00 · último hoy · suele a retiro");
  });
  it("singular, días y domicilio", () => {
    expect(resumenPedidos([ped("ord_a", "entregado", { createdAt: "2026-03-09T09:00:00", deliveryType: "domicilio" })], AHORA, fmt))
      .toBe("1 pedido · MXN 100.00 · último hace 1 día · suele a domicilio");
  });
  it("empate favorece retiro", () => {
    const r = resumenPedidos([ped("ord_a", "confirmado", { deliveryType: "domicilio" }), ped("ord_b", "confirmado")], AHORA, fmt);
    expect(r.endsWith("suele a retiro")).toBe(true);
  });
});

describe("pedidosActuales y apertura directa", () => {
  it("solo en curso, el más reciente primero", () => {
    const l = pedidosActuales([
      ped("ord_a", "entregado"), ped("ord_b", "confirmado", { createdAt: "2026-03-08T09:00:00" }),
      ped("ord_c", "borrador"),
    ]);
    expect(l.map((p) => p.id)).toEqual(["ord_c", "ord_b"]);
  });
  it("abre directo con 1 activo, se reevalúa con los datos y respeta la navegación", () => {
    const uno = [ped("ord_a", "confirmado"), ped("ord_b", "entregado")];
    expect(idAperturaDirecta(uno, false)).toBe("ord_a");
    expect(idAperturaDirecta([...uno, ped("ord_c", "borrador")], false)).toBeNull();
    expect(idAperturaDirecta([], false)).toBeNull();
    expect(idAperturaDirecta(uno, true)).toBeNull();
  });
});

describe("folio y línea 2", () => {
  it("folio unificado", () => {
    expect(folioPedido("ord_ab12cd34")).toBe("PED-AB12CD34");
  });
  it("textoLinea2 puede omitir el tipo", () => {
    const p = ped("ord_a", "confirmado", { lineCount: 2 });
    expect(textoLinea2(p, AHORA).startsWith("Retiro · ")).toBe(true);
    expect(textoLinea2(p, AHORA, false)).not.toContain("Retiro");
    expect(textoLinea2(p, AHORA, false)).toContain("2 artículos");
  });
});
