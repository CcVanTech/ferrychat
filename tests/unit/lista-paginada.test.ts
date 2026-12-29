import { describe, expect, it } from "vitest";
import {
  CoordinadorDeLista, normalizarNavegacion,
  type FetchLike, type RespuestaHttpLike, type RespuestaPaginada,
} from "@/lib/lista-paginada";

type Pedido = { id: string };

function diferida<T>() {
  let resolver!: (valor: T) => void;
  const promesa = new Promise<T>((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

function armarFetch() {
  const llamadas: Array<{ url: string; diferida: ReturnType<typeof diferida<RespuestaHttpLike | null>> }> = [];
  const fetchFalso: FetchLike = (url) => {
    const d = diferida<RespuestaHttpLike | null>();
    llamadas.push({ url, diferida: d });
    return d.promesa;
  };
  return { llamadas, fetchFalso };
}

const ok = (cuerpo: RespuestaPaginada<Pedido>): RespuestaHttpLike => ({
  ok: true, status: 200, json: async () => cuerpo,
});

const fallo = (status: number, code?: string): RespuestaHttpLike => ({
  ok: false, status, json: async () => (code ? { error: { code } } : {}),
});

const pagina = (pagina: number, extra: Partial<RespuestaPaginada<Pedido>> = {}): RespuestaPaginada<Pedido> => ({
  orders: [{ id: `p${pagina}` }],
  total: 37,
  totalGeneral: 142,
  pagina,
  paginas: 2,
  desde: pagina === 1 ? 1 : 26,
  hasta: pagina === 1 ? 25 : 37,
  ref: "ref-1",
  ...extra,
});

const base = {
  clave: "pedidos|estado=confirmado|25",
  consulta: "estado=confirmado",
  limite: 25,
  url: "/api/orders",
  pagina: 1,
  version: 0,
};

describe("102 — coordinador de lista paginada: carreras", () => {
  it("A servida, B en vuelo y regreso a A: reutiliza A, cancela B y conserva totales de A", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Pedido>(fetchFalso);
    let mostrado: RespuestaPaginada<Pedido> | null = null;

    const inicioA = coordinador.preparar(base);
    expect(inicioA.tipo).toBe("pendiente");
    if (inicioA.tipo !== "pendiente") return;
    expect(inicioA.url).toBe("/api/orders?estado=confirmado&limit=25&pagina=1");
    llamadas[0]!.diferida.resolver(ok(pagina(1)));
    const finA = await inicioA.promesa;
    expect(finA.tipo).toBe("ok");
    if (finA.tipo === "ok") mostrado = finA.respuesta;
    expect(mostrado).toMatchObject({ total: 37, totalGeneral: 142, pagina: 1 });

    // B (página 2) queda en vuelo con la referencia del recorrido.
    const inicioB = coordinador.preparar({ ...base, pagina: 2 });
    expect(inicioB.tipo).toBe("pendiente");
    if (inicioB.tipo !== "pendiente") return;
    expect(inicioB.url).toContain("pagina=2");
    expect(inicioB.url).toContain("ref=ref-1");

    // Volver rápido a A antes de que B responda: reutiliza lo servido.
    const vueltaA = coordinador.preparar({ ...base, pagina: 1 });
    expect(vueltaA.tipo).toBe("reusar");

    // B responde tarde: se descarta y no pisa datos ni totales de A.
    llamadas[1]!.diferida.resolver(ok(pagina(2, { total: 99, totalGeneral: 999, orders: [{ id: "b2" }] })));
    const finB = await inicioB.promesa;
    expect(finB).toEqual({ tipo: "descartada" });
    expect(mostrado).toMatchObject({ total: 37, totalGeneral: 142, pagina: 1 });
    expect(coordinador.referenciaActual()).toEqual({ clave: base.clave, ref: "ref-1" });
    expect(llamadas).toHaveLength(2);
  });

  it("cambiar filtros desde página 2 y volver al filtro original no resucita página 2 ni su referencia", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Pedido>(fetchFalso);

    // Filtro original F1 en página 2 (servida).
    const f1 = { clave: "F1", consulta: "", limite: 25, url: "/api/orders", pagina: 1, version: 0 };
    const inicio1 = coordinador.preparar(f1);
    if (inicio1.tipo !== "pendiente") throw new Error("Debe pedir F1");
    llamadas[0]!.diferida.resolver(ok(pagina(1, { ref: "ref-f1" })));
    await inicio1.promesa;
    const inicio2 = coordinador.preparar({ ...f1, pagina: 2 });
    if (inicio2.tipo !== "pendiente") throw new Error("Debe pedir página 2");
    llamadas[1]!.diferida.resolver(ok(pagina(2, { ref: "ref-f1" })));
    await inicio2.promesa;

    // Cambiar a F2: la navegación se normaliza a página 1 y no manda ref de F1.
    let nav = normalizarNavegacion({ clave: "F1", pagina: 2 }, "F2");
    expect(nav).toEqual({ clave: "F2", pagina: 1 });
    const inicioF2 = coordinador.preparar({ ...f1, clave: "F2", consulta: "estado=borrador", version: 0 });
    if (inicioF2.tipo !== "pendiente") throw new Error("Debe pedir F2");
    expect(inicioF2.url).not.toContain("ref=");
    expect(inicioF2.url).toContain("pagina=1");
    llamadas[2]!.diferida.resolver(ok(pagina(1, { ref: "ref-f2", total: 3, totalGeneral: 142 })));
    await inicioF2.promesa;

    // Volver a F1: navegación normalizada a 1 (no a 2) y recorrido nuevo sin ref.
    nav = normalizarNavegacion(nav, "F1");
    expect(nav).toEqual({ clave: "F1", pagina: 1 });
    const inicioVuelta = coordinador.preparar({ ...f1, version: 0 });
    if (inicioVuelta.tipo !== "pendiente") throw new Error("Debe pedir F1 de nuevo");
    expect(inicioVuelta.url).not.toContain("ref=");
    expect(inicioVuelta.url).toContain("pagina=1");
  });

  it("al retroceder a página 1 conserva el corte del recorrido; reiniciar lo renueva explícitamente", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Pedido>(fetchFalso);
    const inicio1 = coordinador.preparar(base);
    if (inicio1.tipo !== "pendiente") throw new Error("Debe pedir página 1");
    llamadas[0]!.diferida.resolver(ok(pagina(1, { ref: "ref-rec" })));
    await inicio1.promesa;

    const inicio2 = coordinador.preparar({ ...base, pagina: 2 });
    if (inicio2.tipo !== "pendiente") throw new Error("Debe pedir página 2");
    expect(inicio2.url).toContain("ref=ref-rec");
    llamadas[1]!.diferida.resolver(ok(pagina(2, { ref: "ref-rec" })));
    await inicio2.promesa;

    // Retroceder a página 1 dentro del mismo recorrido: conserva ref.
    const vuelta = coordinador.preparar({ ...base, pagina: 1, version: 0 });
    if (vuelta.tipo !== "pendiente") throw new Error("Debe pedir página 1 al retroceder");
    expect(vuelta.url).toContain("pagina=1");
    expect(vuelta.url).toContain("ref=ref-rec");
    llamadas[2]!.diferida.resolver(ok(pagina(1, { ref: "ref-rec" })));
    await vuelta.promesa;

    // Reinicio explícito: limpia la referencia y la página 1 pide una nueva.
    coordinador.limpiarReferencia();
    const reinicio = coordinador.preparar({ ...base, pagina: 1, version: 2 });
    if (reinicio.tipo !== "pendiente") throw new Error("Debe pedir página 1 tras reiniciar");
    expect(reinicio.url).not.toContain("ref=");
    llamadas[3]!.diferida.resolver(ok(pagina(1, { ref: "ref-nueva", total: 38, totalGeneral: 143 })));
    const finReinicio = await reinicio.promesa;
    expect(finReinicio.tipo).toBe("ok");
    expect(coordinador.referenciaActual()).toEqual({ clave: base.clave, ref: "ref-nueva" });
  });
});

describe("102 — coordinador de lista paginada: error, reintento y referencia vencida", () => {
  it("un error marca error sin pisar el corte; el reintento conserva ref y totales nuevos", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Pedido>(fetchFalso);
    const inicio1 = coordinador.preparar(base);
    if (inicio1.tipo !== "pendiente") throw new Error("Debe pedir página 1");
    llamadas[0]!.diferida.resolver(ok(pagina(1, { ref: "ref-error" })));
    await inicio1.promesa;

    const fallida = coordinador.preparar({ ...base, pagina: 2, version: 0 });
    if (fallida.tipo !== "pendiente") throw new Error("Debe pedir página 2");
    llamadas[1]!.diferida.resolver(fallo(500));
    expect(await fallida.promesa).toEqual({ tipo: "error" });
    expect(coordinador.referenciaActual()).toEqual({ clave: base.clave, ref: "ref-error" });

    // Reintento (version nueva) mantiene el corte y, al responder, actualiza totales.
    const reintento = coordinador.preparar({ ...base, pagina: 2, version: 1 });
    if (reintento.tipo !== "pendiente") throw new Error("Debe reintentar página 2");
    expect(reintento.url).toContain("ref=ref-error");
    llamadas[2]!.diferida.resolver(ok(pagina(2, { ref: "ref-error", total: 38, totalGeneral: 143, orders: [{ id: "p2b" }] })));
    const fin = await reintento.promesa;
    expect(fin.tipo).toBe("ok");
    if (fin.tipo === "ok") {
      expect(fin.respuesta).toMatchObject({ total: 38, totalGeneral: 143, pagina: 2, orders: [{ id: "p2b" }] });
    }
  });

  it("referencia vencida limpia el corte y el siguiente intento pide página 1 sin ref", async () => {
    const { llamadas, fetchFalso } = armarFetch();
    const coordinador = new CoordinadorDeLista<Pedido>(fetchFalso);
    const inicio1 = coordinador.preparar(base);
    if (inicio1.tipo !== "pendiente") throw new Error("Debe pedir página 1");
    llamadas[0]!.diferida.resolver(ok(pagina(1, { ref: "ref-vieja" })));
    await inicio1.promesa;

    const vencida = coordinador.preparar({ ...base, pagina: 2, version: 0 });
    if (vencida.tipo !== "pendiente") throw new Error("Debe pedir página 2");
    llamadas[1]!.diferida.resolver(fallo(410, "referencia_vencida"));
    expect(await vencida.promesa).toEqual({ tipo: "referencia" });
    expect(coordinador.referenciaActual()).toBeNull();

    const reinicio = coordinador.preparar({ ...base, pagina: 1, version: 1 });
    if (reinicio.tipo !== "pendiente") throw new Error("Debe pedir página 1 tras vencer");
    expect(reinicio.url).not.toContain("ref=");
    llamadas[2]!.diferida.resolver(ok(pagina(1, { ref: "ref-fresca" })));
    expect((await reinicio.promesa).tipo).toBe("ok");
  });
});
