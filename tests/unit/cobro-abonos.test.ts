import { describe, expect, it } from "vitest";
import { admiteCobro, importeDeAbono, puedeAnularAbono, registrarAbonoSchema, resumenDeCobro } from "@/lib/cobro";
import { textoEventoPedido } from "@/lib/eventos-hilo";
import { pagosSchema } from "@/lib/negocio-ajustes";
import { appNavGroups, settingsSections } from "@/lib/nav";

describe("Cobro manual de pedidos", () => {
  it("acepta solo importes positivos y exactos", () => {
    for (const n of [0, -1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "100"]) {
      expect(registrarAbonoSchema.safeParse({ amountMinor: n, method: "efectivo" }).success).toBe(false);
    }
    expect(registrarAbonoSchema.safeParse({ amountMinor: 100, method: "efectivo" }).success).toBe(true);
    for (const s of ["", "0", "-0.01", "2.001", "1e3", "1,000.25", "999999999999999999"]) expect(importeDeAbono(s)).toBeNull();
    expect(importeDeAbono(" 10,29 ")).toBe(1029);
    expect(importeDeAbono("0.01")).toBe(1);
  });

  it("deriva el pago y no cuenta abonos anulados", () => {
    expect(resumenDeCobro(990, [])).toEqual({ estado: "pendiente", pagadoMinor: 0, saldoMinor: 990 });
    expect(resumenDeCobro(990, [{ amountMinor: 400 }, { amountMinor: 22, voidedAt: new Date() }])).toEqual({
      estado: "abonado", pagadoMinor: 400, saldoMinor: 590,
    });
    expect(resumenDeCobro(990, [{ amountMinor: 400 }, { amountMinor: 590 }])).toEqual({ estado: "pagado", pagadoMinor: 990, saldoMinor: 0 });
  });

  it("muestra acciones según rol y estado operativo, y mantiene texto de eventos sin datos de pago", () => {
    expect(["owner", "admin", "member", null].map(puedeAnularAbono)).toEqual([true, true, false, false]);
    expect(["borrador", "confirmado", "preparando", "entregado", "cancelado"].map(admiteCobro)).toEqual([false, true, true, true, false]);
    const comun = { folio: "PED-ABC", actorNombre: "Caja", amount: "$50", method: "otro", reference: "no mostrar" };
    expect(textoEventoPedido({ ...comun, cambio: "abono_registrado" })).toBe("Abono registrado en el pedido PED-ABC");
    expect(textoEventoPedido({ ...comun, cambio: "abono_anulado" })).toBe("Abono anulado en el pedido PED-ABC");
  });

  it("tiene cuatro métodos activos de fábrica, rechaza claves duplicadas y aplica las banderas a la navegación", () => {
    const { methods } = pagosSchema.parse({});
    expect(methods.filter((m) => m.active).map((m) => m.key)).toEqual(["efectivo", "transferencia", "tarjeta", "otro"]);
    expect(pagosSchema.safeParse({ methods: [methods[0], methods[0]] }).success).toBe(false);
    expect(settingsSections({ pagos: true }).find((s) => s.title === "Negocio")?.links).toContainEqual({ href: "/settings/payments", label: "Pagos" });
    expect(settingsSections({}).flatMap((s) => s.links).some((l) => l.href === "/settings/payments")).toBe(false);
    expect(appNavGroups({ pedidos: true }).flatMap((g) => g.items).find((i) => i.href === "/orders")?.badge).toBe("saldos");
  });
});
