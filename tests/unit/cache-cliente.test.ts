import { describe, expect, it, vi } from "vitest";
import {
  almacenEnMemoria,
  crearCacheCliente,
  usarAlmacenCache,
  vaciarCachesCliente,
  type AlmacenCache,
  type EntradaCache,
} from "@/lib/cache-cliente";

let secuencia = 0;
const claveNueva = () => `prueba-${++secuencia}`;

/** Almacén falso: un Map envuelto, con latencia asíncrona opcional y registro de llamadas. */
function almacenFalso(latencia = false) {
  const mapa = new Map<string, EntradaCache>();
  const llamadas: string[] = [];
  const espera = async () => {
    if (latencia) await new Promise((r) => setTimeout(r, 5));
  };
  const almacen: AlmacenCache = {
    async leer<T>(clave: string) {
      llamadas.push(`leer:${clave}`);
      await espera();
      return mapa.get(clave) as EntradaCache<T> | undefined;
    },
    async escribir<T>(clave: string, valor: T, vence: number) {
      llamadas.push(`escribir:${clave}`);
      await espera();
      mapa.set(clave, { valor, vence });
    },
    async borrar(clave) {
      llamadas.push(`borrar:${clave}`);
      await espera();
      mapa.delete(clave);
    },
    async vaciar() {
      mapa.clear();
    },
  };
  return { almacen, mapa, llamadas };
}

function armar(ttlMs = 60_000, almacen?: AlmacenCache) {
  let t = 0;
  const cargar = vi.fn<() => Promise<{ n: number } | null>>();
  let n = 0;
  cargar.mockImplementation(async () => ({ n: ++n }));
  const clave = claveNueva();
  const cache = crearCacheCliente({ clave, cargar, ttlMs, ahora: () => t, almacen });
  return { cache, cargar, clave, avanzar: (ms: number) => (t += ms) };
}

describe("cache-cliente", () => {
  it("comparte la promesa en vuelo: varias lecturas, una petición", async () => {
    const { cache, cargar } = armar();
    const [a, b, c] = await Promise.all([cache.obtener(), cache.obtener(), cache.obtener()]);
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it("sirve de la caché dentro del TTL y vuelve a pedir al vencer", async () => {
    const { cache, cargar, avanzar } = armar(1000);
    await cache.obtener();
    avanzar(999);
    await cache.obtener();
    expect(cargar).toHaveBeenCalledTimes(1);
    avanzar(2);
    expect(await cache.obtener()).toEqual({ n: 2 });
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("invalidar fuerza una petición nueva", async () => {
    const { cache, cargar } = armar();
    await cache.obtener();
    cache.invalidar();
    expect(await cache.obtener()).toEqual({ n: 2 });
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("no guarda fallos (null ni excepciones)", async () => {
    const { cache, cargar } = armar();
    cargar.mockResolvedValueOnce(null);
    expect(await cache.obtener()).toBeNull();
    cargar.mockRejectedValueOnce(new Error("red"));
    expect(await cache.obtener()).toBeNull();
    expect(await cache.obtener()).toEqual({ n: 1 });
    expect(cargar).toHaveBeenCalledTimes(3);
  });

  it("una invalidación durante la petición descarta su resultado", async () => {
    const { cache, cargar } = armar();
    let soltar!: (v: { n: number }) => void;
    cargar.mockImplementationOnce(() => new Promise((r) => (soltar = r)));
    const vieja = cache.obtener();
    // La lectura es asíncrona: deja que la petición arranque antes de invalidar.
    await new Promise((r) => setTimeout(r, 0));
    cache.invalidar();
    soltar({ n: 99 });
    expect(await vieja).toEqual({ n: 99 });
    expect(await cache.obtener()).toEqual({ n: 1 });
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("vaciarCachesCliente vacía todas las cachés (cierre de sesión)", async () => {
    const a = armar();
    const b = armar();
    await a.cache.obtener();
    await b.cache.obtener();
    vaciarCachesCliente();
    await a.cache.obtener();
    await b.cache.obtener();
    expect(a.cargar).toHaveBeenCalledTimes(2);
    expect(b.cargar).toHaveBeenCalledTimes(2);
  });

  it("repetir una clave lanza", () => {
    const { clave } = armar();
    expect(() =>
      crearCacheCliente({ clave, cargar: async () => ({ n: 0 }) }),
    ).toThrow(/ya está en uso/);
  });
});

describe.each([
  ["almacén falso síncrono", false],
  ["almacén falso con latencia", true],
])("cache-cliente con %s", (_nombre, latencia) => {
  it("usa el almacén inyectado: guarda el valor resuelto con su vencimiento", async () => {
    const { almacen, mapa } = almacenFalso(latencia);
    const { cache, clave, cargar } = armar(1000, almacen);
    expect(await cache.obtener()).toEqual({ n: 1 });
    expect(mapa.get(clave)).toEqual({ valor: { n: 1 }, vence: 1000 });
    expect(await cache.obtener()).toEqual({ n: 1 });
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("sirve un valor ya presente en el almacén sin cargar", async () => {
    const { almacen, mapa } = almacenFalso(latencia);
    const { cache, clave, cargar } = armar(1000, almacen);
    mapa.set(clave, { valor: { n: 42 }, vence: 500 });
    expect(await cache.obtener()).toEqual({ n: 42 });
    expect(cargar).not.toHaveBeenCalled();
  });

  it("respeta el TTL del almacén", async () => {
    const { almacen } = almacenFalso(latencia);
    const { cache, cargar, avanzar } = armar(1000, almacen);
    await cache.obtener();
    avanzar(999);
    await cache.obtener();
    expect(cargar).toHaveBeenCalledTimes(1);
    avanzar(2);
    expect(await cache.obtener()).toEqual({ n: 2 });
  });

  it("lecturas simultáneas comparten una sola petición", async () => {
    const { almacen } = almacenFalso(latencia);
    const { cache, cargar } = armar(1000, almacen);
    const r = await Promise.all([cache.obtener(), cache.obtener(), cache.obtener()]);
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(r[0]).toBe(r[1]);
  });

  it("invalidar borra del almacén y la siguiente lectura pide de nuevo", async () => {
    const { almacen, mapa } = almacenFalso(latencia);
    const { cache, clave, cargar } = armar(1000, almacen);
    await cache.obtener();
    cache.invalidar();
    expect(await cache.obtener()).toEqual({ n: 2 });
    expect(cargar).toHaveBeenCalledTimes(2);
    expect(mapa.get(clave)?.valor).toEqual({ n: 2 });
  });

  it("una invalidación con petición en vuelo no deja el dato viejo en el almacén", async () => {
    const { almacen, mapa } = almacenFalso(latencia);
    const { cache, clave, cargar } = armar(1000, almacen);
    let soltar!: (v: { n: number }) => void;
    cargar.mockImplementationOnce(() => new Promise((r) => (soltar = r)));
    const vieja = cache.obtener();
    // Deja que la lectura inicial del almacén termine y la petición arranque.
    await new Promise((r) => setTimeout(r, 20));
    cache.invalidar();
    soltar({ n: 99 });
    expect(await vieja).toEqual({ n: 99 });
    await new Promise((r) => setTimeout(r, 20));
    expect(mapa.has(clave)).toBe(false);
    expect(await cache.obtener()).toEqual({ n: 1 });
  });

  it("no guarda fallos en el almacén", async () => {
    const { almacen, mapa } = almacenFalso(latencia);
    const { cache, cargar } = armar(1000, almacen);
    cargar.mockResolvedValueOnce(null);
    expect(await cache.obtener()).toBeNull();
    cargar.mockRejectedValueOnce(new Error("red"));
    expect(await cache.obtener()).toBeNull();
    expect(mapa.size).toBe(0);
    expect(await cache.obtener()).toEqual({ n: 1 });
    expect(mapa.size).toBe(1);
  });

  it("vaciarCachesCliente suelta lo guardado en el almacén inyectado", async () => {
    const { almacen, mapa } = almacenFalso(latencia);
    const { cache, cargar } = armar(1000, almacen);
    await cache.obtener();
    vaciarCachesCliente();
    expect(await cache.obtener()).toEqual({ n: 2 });
    expect(cargar).toHaveBeenCalledTimes(2);
    expect(mapa.size).toBe(1);
  });
});

describe("almacén", () => {
  it("un almacén que falla no tumba la lectura", async () => {
    const roto: AlmacenCache = {
      leer: () => Promise.reject(new Error("x")),
      escribir: () => Promise.reject(new Error("x")),
      borrar: () => Promise.reject(new Error("x")),
      vaciar: () => Promise.reject(new Error("x")),
    };
    const { cache, cargar } = armar(1000, roto);
    expect(await cache.obtener()).toEqual({ n: 1 });
    cache.invalidar();
    expect(await cache.obtener()).toEqual({ n: 2 });
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("almacenEnMemoria guarda, lee, borra y vacía", async () => {
    const a = almacenEnMemoria();
    await a.escribir("k", { x: 1 }, 10);
    expect(await a.leer("k")).toEqual({ valor: { x: 1 }, vence: 10 });
    await a.borrar("k");
    expect(await a.leer("k")).toBeUndefined();
    await a.escribir("k", 1, 1);
    await a.vaciar();
    expect(await a.leer("k")).toBeUndefined();
  });

  it("usarAlmacenCache reemplaza el almacén por defecto (se resuelve al usar)", async () => {
    const { almacen, mapa } = almacenFalso();
    const { cache, clave } = armar(1000);
    usarAlmacenCache(almacen);
    try {
      await cache.obtener();
      expect(mapa.has(clave)).toBe(true);
    } finally {
      usarAlmacenCache(almacenEnMemoria());
    }
  });
});
