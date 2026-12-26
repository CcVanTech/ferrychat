import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fotoInternaDeSaldoParaEtiqueta, revalidarSaldoParaEtiqueta } from "@/server/orders/saldo-etiqueta";
import { totalAbonado } from "@/server/orders/pagos";

vi.mock("@/server/orders/pagos", () => ({ totalAbonado: vi.fn() }));
const abonado = vi.mocked(totalAbonado);
const destino = { organizationId: "org_propia", orderId: "ord_123" };
const fila = { status: "confirmado", deliveryType: "domicilio", totalMinor: 10000, moneda: "USD" };

function transaccion(devolver: typeof fila[] = [fila]) {
  const bloqueo = vi.fn().mockResolvedValue(devolver);
  const where = vi.fn().mockReturnValue({ limit: () => ({ for: bloqueo }) });
  const select = vi.fn().mockReturnValue({ from: () => ({ where }) });
  const tx = { select } as unknown as Parameters<typeof fotoInternaDeSaldoParaEtiqueta>[0];
  return { tx, where, bloqueo, select };
}

describe("C08 · revalidación interna, no es una autorización de impresión", () => {
  beforeEach(() => abonado.mockReset());

  it("lee saldo después del bloqueo, siempre acotado a pedido y organización", async () => {
    const { tx, where, bloqueo } = transaccion();
    abonado.mockResolvedValue(4000);
    expect(await fotoInternaDeSaldoParaEtiqueta(tx, destino)).toEqual({ ...destino, saldoMinor: 6000, moneda: "USD" });
    expect(bloqueo).toHaveBeenCalledWith("no key update");
    expect(abonado.mock.invocationCallOrder[0]).toBeGreaterThan(bloqueo.mock.invocationCallOrder[0]!);
    expect(abonado).toHaveBeenCalledWith(tx, destino.organizationId, destino.orderId);
    expect(new PgDialect().sqlToQuery(where.mock.calls[0]?.[0])).toMatchObject({
      sql: expect.stringMatching(/organization_id.*=.*and.*id.*=/i),
      params: [destino.organizationId, destino.orderId],
    });
  });

  it("tras un abono posterior, rechaza la vista previa de 100 y comprueba que una nueva lee 60", async () => {
    const { tx } = transaccion();
    abonado.mockResolvedValueOnce(0).mockResolvedValue(4000);
    const previa = await fotoInternaDeSaldoParaEtiqueta(tx, destino);
    expect(previa?.saldoMinor).toBe(10000);
    expect(await revalidarSaldoParaEtiqueta(tx, destino, previa!)).toBe("vista_previa_desactualizada");
    const nueva = await fotoInternaDeSaldoParaEtiqueta(tx, destino);
    expect(nueva?.saldoMinor).toBe(6000);
    expect(await revalidarSaldoParaEtiqueta(tx, destino, nueva!)).toBe("vigente");
  });

  it("el pago total invalida, el saldo cero no pasa y la anulación vuelve a invalidar", async () => {
    const { tx } = transaccion();
    const previa = { ...destino, moneda: "USD", saldoMinor: 6000 };
    abonado.mockResolvedValue(10000);
    expect(await revalidarSaldoParaEtiqueta(tx, destino, previa)).toBe("vista_previa_desactualizada");
    const pagada = { ...previa, saldoMinor: 0 };
    expect(await revalidarSaldoParaEtiqueta(tx, destino, pagada)).toBe("sin_saldo");
    abonado.mockResolvedValue(4000);
    expect(await revalidarSaldoParaEtiqueta(tx, destino, pagada)).toBe("vista_previa_desactualizada");
  });

  it("no consulta si la vista previa es de otro pedido o negocio; no lee abonos de un pedido no elegible", async () => {
    const { tx, select } = transaccion([{ ...fila, status: "cancelado" }]);
    const previa = { ...destino, moneda: "USD", saldoMinor: 6000 };
    expect(await revalidarSaldoParaEtiqueta(tx, destino, { ...previa, organizationId: "otra_org" })).toBe("no_disponible");
    expect(await revalidarSaldoParaEtiqueta(tx, destino, { ...previa, orderId: "ord_otro" })).toBe("no_disponible");
    expect(select).not.toHaveBeenCalled();
    expect(await revalidarSaldoParaEtiqueta(tx, destino, previa)).toBe("no_disponible");
    expect(abonado).not.toHaveBeenCalled();
  });
});
