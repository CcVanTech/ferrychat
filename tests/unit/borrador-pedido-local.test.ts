import { describe, expect, it } from "vitest";
import {
  VIGENCIA_BORRADOR_PEDIDO_MS, borrarBorradorPedido, claveBorradorPedido, guardarBorradorPedido,
  leerBorradorPedido, limpiarBorradoresPedido, normalizarBorradorPedido, servidorCambioDesde,
} from "@/lib/borrador-pedido-local";

function almacenFalso(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
    removeItem: (k: string) => { datos.delete(k); },
    key: (i: number) => [...datos.keys()][i] ?? null,
    get length() { return datos.size; },
  };
}

const DATOS = {
  actualizadoServidor: "2026-01-01T10:00:00.000Z",
  lineas: [{ inventoryItemId: "it_1", quantity: 3 }],
  deliveryType: "domicilio" as const, direccion: "Calle 1", fecha: "2026-12-24" as string | null,
  direccionId: "cad_1" as string | null, nota: "Tocar timbre",
};
const AHORA = 1_800_000_000_000;

describe("copia local del borrador de pedido", () => {
  it("guarda y lee con la llave por pedido", () => {
    const a = almacenFalso();
    expect(guardarBorradorPedido(a, "ord_1", DATOS, AHORA)).toBe(true);
    expect(a.datos.has("ferrychat:pedido-borrador:ord_1")).toBe(true);
    const leido = leerBorradorPedido(a, "ord_1", AHORA + 1000);
    expect(leido).toMatchObject({ version: 2, guardadoEn: AHORA, ...DATOS });
    expect(leerBorradorPedido(a, "ord_2", AHORA)).toBeNull();
  });

  it("vence a los 7 días: al leer se borra", () => {
    const a = almacenFalso();
    guardarBorradorPedido(a, "ord_1", DATOS, AHORA);
    expect(leerBorradorPedido(a, "ord_1", AHORA + VIGENCIA_BORRADOR_PEDIDO_MS)).not.toBeNull();
    expect(leerBorradorPedido(a, "ord_1", AHORA + VIGENCIA_BORRADOR_PEDIDO_MS + 1)).toBeNull();
    expect(a.datos.has(claveBorradorPedido("ord_1"))).toBe(false);
  });

  it("JSON inválido, forma rota o versión distinta: se ignora y se borra", () => {
    for (const crudo of ["{no es json", "null", JSON.stringify({ version: 99, guardadoEn: AHORA }),
      JSON.stringify({ version: 1, guardadoEn: AHORA, actualizadoServidor: "x", lineas: [{ inventoryItemId: "a", quantity: 0 }], deliveryType: "retiro", direccion: "", nota: "" })]) {
      const a = almacenFalso({ [claveBorradorPedido("ord_1")]: crudo });
      expect(leerBorradorPedido(a, "ord_1", AHORA)).toBeNull();
      expect(a.datos.size).toBe(0);
    }
  });

  it("sin almacenamiento o con almacén que lanza, nada rompe", () => {
    expect(guardarBorradorPedido(null, "o", DATOS)).toBe(false);
    expect(leerBorradorPedido(undefined, "o")).toBeNull();
    const roto = {
      getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); },
    };
    expect(guardarBorradorPedido(roto, "o", DATOS)).toBe(false);
    expect(leerBorradorPedido(roto, "o")).toBeNull();
    expect(() => borrarBorradorPedido(roto, "o")).not.toThrow();
  });

  it("detecta que el servidor cambió desde la copia", () => {
    expect(servidorCambioDesde(DATOS, "2026-01-01T10:00:00.000Z")).toBe(false);
    expect(servidorCambioDesde(DATOS, "2026-01-02T08:00:00.000Z")).toBe(true);
  });

  it("limpiar borra solo las llaves de borradores de pedido", () => {
    const a = almacenFalso({ otra: "1" });
    guardarBorradorPedido(a, "ord_1", DATOS, AHORA);
    guardarBorradorPedido(a, "ord_2", DATOS, AHORA);
    limpiarBorradoresPedido(a);
    expect([...a.datos.keys()]).toEqual(["otra"]);
  });

  it("087: la fecha y la dirección elegida viajan en la copia", () => {
    const a = almacenFalso();
    guardarBorradorPedido(a, "ord_1", { ...DATOS, fecha: "2027-01-02", direccionId: "cad_9" }, AHORA);
    expect(leerBorradorPedido(a, "ord_1", AHORA)).toMatchObject({ fecha: "2027-01-02", direccionId: "cad_9" });
    guardarBorradorPedido(a, "ord_2", { ...DATOS, fecha: null, direccionId: null }, AHORA);
    expect(leerBorradorPedido(a, "ord_2", AHORA)).toMatchObject({ fecha: null, direccionId: null });
  });

  it("087: una copia de la versión 1 (sin fecha ni dirección elegida) se sigue leyendo", () => {
    const { fecha: _f, direccionId: _d, ...v1 } = DATOS;
    const a = almacenFalso({ [claveBorradorPedido("ord_1")]: JSON.stringify({ version: 1, guardadoEn: AHORA, ...v1 }) });
    expect(leerBorradorPedido(a, "ord_1", AHORA + 1)).toMatchObject({ version: 1, direccion: "Calle 1", fecha: null, direccionId: null });
  });

  it("087: al escribir siempre se usa la versión 2", () => {
    const a = almacenFalso();
    guardarBorradorPedido(a, "ord_1", DATOS, AHORA);
    expect(JSON.parse(a.datos.get(claveBorradorPedido("ord_1"))!).version).toBe(2);
  });

  it("087: una fecha rota en la copia se descarta sin invalidar el resto", () => {
    expect(normalizarBorradorPedido({ ...DATOS, version: 2, guardadoEn: AHORA, fecha: "2026-02-30" })).toMatchObject({ fecha: null, direccion: "Calle 1" });
  });

  it("normalizar rechaza tipos incorrectos", () => {
    expect(normalizarBorradorPedido({ ...DATOS, version: 1, guardadoEn: "ayer" })).toBeNull();
    expect(normalizarBorradorPedido({ ...DATOS, version: 1, guardadoEn: AHORA, deliveryType: "otro" })).toBeNull();
    expect(normalizarBorradorPedido({ ...DATOS, version: 1, guardadoEn: AHORA })).not.toBeNull();
  });
});
