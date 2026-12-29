import { describe, expect, it } from "vitest";
import {
  aplicarLecturaSaldos, aplicarPaginaSaldos, interpretarSaldos, leerSaldosDe, saldosDe,
  saldosIniciales, sinDeudaConfirmada, type SaldoPendienteDto, type SaldosEstado,
} from "@/lib/saldos-contacto";

const s = (n: number): SaldoPendienteDto => ({ id: `ord_${n}`, folio: `P-${n}`, currency: "USD", saldoMinor: n * 100 });
const ok = (orders: SaldoPendienteDto[], hasMore = false, nextCursor: string | null = null) =>
  ({ ok: true as const, orders, hasMore, nextCursor });
const respuesta = (status: number, cuerpo: unknown) => (async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;

describe("lectura de saldos: fallo ≠ vacío", () => {
  it("red, HTTP no exitoso y JSON inválido son fallo, no lista vacía", async () => {
    expect(await leerSaldosDe("c1", null, (async () => { throw new Error("red"); }) as typeof fetch)).toEqual({ ok: false });
    expect(await leerSaldosDe("c1", null, respuesta(500, { orders: [] }))).toEqual({ ok: false });
    expect(await leerSaldosDe("c1", null, (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch)).toEqual({ ok: false });
    expect(await leerSaldosDe("c1", null, respuesta(200, { sin: "orders" }))).toEqual({ ok: false });
    expect(await leerSaldosDe("c1", null, respuesta(200, { orders: [{ id: 1 }] }))).toEqual({ ok: false });
  });

  it("una respuesta buena vacía sí es «sin saldo» y hasMore sin cursor es fallo", async () => {
    expect(await leerSaldosDe("c1", null, respuesta(200, { orders: [], hasMore: false, count: 0 }))).toEqual(ok([]));
    expect(interpretarSaldos({ orders: [s(1)], hasMore: true })).toEqual({ ok: false });
    expect(interpretarSaldos({ orders: [s(1)], hasMore: true, nextCursor: "abc" })).toEqual(ok([s(1)], true, "abc"));
  });

  it("pide la página con el cursor y el contacto codificados", async () => {
    let url = "";
    await leerSaldosDe("c 1", "cur/sor", (async (u: string) => { url = u; return new Response(JSON.stringify({ orders: [] })); }) as unknown as typeof fetch);
    expect(url).toBe("/api/orders/pending-balances?contactId=c+1&cursor=cur%2Fsor");
  });
});

describe("estado: error, último dato y reintento", () => {
  it("antes de leer o con error sin dato NO se confirma ausencia de deuda (no abre directo)", () => {
    expect(sinDeudaConfirmada(saldosIniciales("c1"))).toBe(false);
    const fallido = aplicarLecturaSaldos(null, "c1", { ok: false });
    expect(fallido).toMatchObject({ conocido: false, error: true });
    expect(sinDeudaConfirmada(fallido)).toBe(false);
  });

  it("una lectura vacía exitosa confirma; un fallo posterior conserva el dato y lo marca desactualizado", () => {
    const vacio = aplicarLecturaSaldos(null, "c1", ok([]));
    expect(sinDeudaConfirmada(vacio)).toBe(true);
    const tras = aplicarLecturaSaldos(vacio, "c1", { ok: false });
    expect(tras).toMatchObject({ conocido: true, error: true, saldos: [] });
    expect(sinDeudaConfirmada(tras)).toBe(false);

    const con = aplicarLecturaSaldos(null, "c1", ok([s(1), s(2)]));
    const viejo = aplicarLecturaSaldos(con, "c1", { ok: false });
    expect(viejo.saldos.map((x) => x.folio)).toEqual(["P-1", "P-2"]);
    expect(viejo.error).toBe(true);
  });

  it("el reintento exitoso limpia el error y reemplaza el dato", () => {
    const viejo = aplicarLecturaSaldos(aplicarLecturaSaldos(null, "c1", ok([s(1)])), "c1", { ok: false });
    const nuevo = aplicarLecturaSaldos(viejo, "c1", ok([s(3)]));
    expect(nuevo).toMatchObject({ error: false, saldos: [s(3)] });
  });

  it("con varios pedidos conserva el folio exacto de cada saldo", () => {
    const e = aplicarLecturaSaldos(null, "c1", ok([s(7), s(9)]));
    expect(e.saldos.map((x) => [x.id, x.folio, x.saldoMinor])).toEqual([["ord_7", "P-7", 700], ["ord_9", "P-9", 900]]);
  });
});

describe("cambio de contacto", () => {
  it("nunca asoma los saldos de otro contacto", () => {
    const a = aplicarLecturaSaldos(null, "A", ok([s(1)]));
    expect(saldosDe(a, "B")).toEqual(saldosIniciales("B"));
    expect(saldosDe(a, "A").saldos).toHaveLength(1);
  });

  it("un fallo del contacto nuevo no hereda el dato del anterior", () => {
    const a = aplicarLecturaSaldos(null, "A", ok([s(1)]));
    const b = aplicarLecturaSaldos(a, "B", { ok: false });
    expect(b).toMatchObject({ contactId: "B", conocido: false, error: true, saldos: [] });
  });

  it("una página tardía del contacto anterior no se mezcla con el actual", () => {
    const b = aplicarLecturaSaldos(aplicarLecturaSaldos(null, "A", ok([s(1)], true, "c")), "B", ok([s(5)]));
    const mezcla = aplicarPaginaSaldos(b, "A", ok([s(2)]));
    expect(mezcla.contactId).toBe("A");
    expect(mezcla.saldos.map((x) => x.id)).toEqual(["ord_2"]);
    expect(saldosDe(mezcla, "B").saldos).toEqual([]);
  });
});

describe("lista incompleta (hasMore)", () => {
  const primera = (): SaldosEstado => aplicarLecturaSaldos(null, "c1", ok([s(1), s(2)], true, "cur1"));

  it("hasMore no se ignora y no autoriza apertura directa", () => {
    expect(primera()).toMatchObject({ hayMas: true, siguiente: "cur1" });
    expect(sinDeudaConfirmada(aplicarLecturaSaldos(null, "c1", ok([], true, "x")))).toBe(false);
  });

  it("la página siguiente se agrega sin repetir y llega al final", () => {
    const p2 = aplicarPaginaSaldos(primera(), "c1", ok([s(2), s(3)], false, null));
    expect(p2.saldos.map((x) => x.folio)).toEqual(["P-1", "P-2", "P-3"]);
    expect(p2).toMatchObject({ hayMas: false, siguiente: null, errorMas: false });
  });

  it("si falla la página conserva lo mostrado, marca errorMas y se puede reintentar", () => {
    const f = aplicarPaginaSaldos(primera(), "c1", { ok: false });
    expect(f).toMatchObject({ errorMas: true, hayMas: true, siguiente: "cur1" });
    expect(f.saldos).toHaveLength(2);
    expect(aplicarPaginaSaldos(f, "c1", ok([s(3)])).errorMas).toBe(false);
  });
});

describe("AlertaSaldos: lo que ve la persona", () => {
  const html = async (estado: SaldosEstado, cargandoMas = false) => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { AlertaSaldos } = await import("@/components/orders/alerta-saldos");
    return renderToStaticMarkup(createElement(AlertaSaldos, {
      saldos: { estado, recargar: async () => {}, verMas: async () => {}, cargandoMas }, onCobro: () => {},
    }));
  };

  it("error sin dato: alerta accionable con Reintentar, nunca «sin saldo»", async () => {
    const h = await html(aplicarLecturaSaldos(null, "c1", { ok: false }));
    expect(h).toContain('role="alert"');
    expect(h).toContain("No se pudieron consultar los saldos pendientes");
    expect(h).toContain("Reintentar");
  });

  it("error con último dato: lista los folios y avisa que están desactualizados", async () => {
    const e = aplicarLecturaSaldos(aplicarLecturaSaldos(null, "c1", ok([s(1), s(2)])), "c1", { ok: false });
    const h = await html(e);
    expect(h).toContain("Datos desactualizados");
    expect(h).toContain("Registrar abono en P-1");
    expect(h).toContain("Registrar abono en P-2");
    expect(h).toContain("Reintentar");
  });

  it("sin saldo confirmado no dibuja nada; cargando muestra estado", async () => {
    expect(await html(aplicarLecturaSaldos(null, "c1", ok([])))).toBe("");
    expect(await html(saldosIniciales("c1"))).toContain("Consultando saldos pendientes");
  });

  it("lista incompleta: avisa y ofrece «Ver más saldos» (o reintentar si falló)", async () => {
    const e = aplicarLecturaSaldos(null, "c1", ok([s(1), s(2)], true, "cur"));
    const h = await html(e);
    expect(h).toContain("Hay más de 2 pedidos con saldo pendiente");
    expect(h).toContain("Ver más saldos");
    expect(await html(aplicarPaginaSaldos(e, "c1", { ok: false }))).toContain("Reintentar ver más saldos");
    expect(await html(e, true)).toContain("Cargando…");
  });
});

describe("turnos de lectura (A→B→A)", () => {
  it("una respuesta vieja de A no se acepta tras A→B→A aunque la nueva no haya llegado", async () => {
    const { crearTurnosDeSaldos } = await import("@/lib/saldos-contacto");
    const t = crearTurnosDeSaldos();
    const a1 = t.abrir();           // lectura de A
    t.abrir();                      // cambio a B (invalida)
    t.abrir();                      // vuelta a A (invalida de nuevo)
    expect(t.vigente(a1)).toBe(false);
    const a2 = t.abrir();           // lectura nueva de A, aún sin aplicar
    expect(t.vigente(a1)).toBe(false);
    expect(t.vigente(a2)).toBe(true);
  });

  it("una página pedida antes de una recarga o cambio de contacto queda obsoleta", async () => {
    const { crearTurnosDeSaldos } = await import("@/lib/saldos-contacto");
    const t = crearTurnosDeSaldos();
    t.abrir();
    const pagina = t.actual();
    expect(t.vigente(pagina)).toBe(true);
    t.abrir();                      // recarga completa
    expect(t.vigente(pagina)).toBe(false);
  });

  it("un resultado obsoleto no contamina el estado más reciente (aplicación condicionada al turno)", async () => {
    const { crearTurnosDeSaldos } = await import("@/lib/saldos-contacto");
    const t = crearTurnosDeSaldos();
    let est: SaldosEstado | null = null;
    const viejo = t.abrir();
    const nuevo = t.abrir();
    if (t.vigente(nuevo)) est = aplicarLecturaSaldos(est, "A", ok([s(2)]));
    if (t.vigente(viejo)) est = aplicarLecturaSaldos(est, "A", ok([s(1)]));
    expect(est!.saldos.map((x) => x.id)).toEqual(["ord_2"]);
  });
});
