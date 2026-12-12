/**
 * Caché del navegador para datos estables durante la sesión (plantillas,
 * respuestas rápidas, etapas). Vive en el NAVEGADOR: un Redis es de servidor y
 * aquí no encaja; `AlmacenCache` solo deja el punto de extensión para cambiar
 * DÓNDE se guarda el valor (hoy memoria; mañana, p. ej., sessionStorage).
 *
 * - Comparte la PROMESA en vuelo (siempre en memoria: no se puede serializar),
 *   así que varios componentes que montan a la vez hacen una sola petición.
 *   El almacén guarda solo el valor ya resuelto y su vencimiento (`ttlMs`, 60 s
 *   por defecto).
 * - Nunca se cachea un fallo: si `cargar` devuelve null o lanza, la siguiente
 *   lectura vuelve a pedir.
 * - `invalidar()` descarta el valor y también ignora lo que traiga una
 *   petición que ya estaba en vuelo (para no guardar un dato anterior a la
 *   edición).
 * - `vaciarCachesCliente()` vacía todas: se llama al cerrar sesión, para que
 *   nada cruce de usuario ni de organización.
 * - Cada caché lleva una `clave` única; repetirla lanza (dos cachés con la
 *   misma clave se pisarían en el almacén).
 */

export type EntradaCache<T = unknown> = { valor: T; vence: number };

/** Dónde se guarda el valor resuelto. Asíncrona para que encaje un adaptador remoto. */
export interface AlmacenCache {
  leer<T>(clave: string): Promise<EntradaCache<T> | undefined>;
  escribir<T>(clave: string, valor: T, vence: number): Promise<void>;
  borrar(clave: string): Promise<void>;
  vaciar(): Promise<void>;
}

/** Estrategia por defecto: un Map en memoria. */
export function almacenEnMemoria(): AlmacenCache {
  const mapa = new Map<string, EntradaCache>();
  return {
    async leer<T>(clave: string) {
      return mapa.get(clave) as EntradaCache<T> | undefined;
    },
    async escribir<T>(clave: string, valor: T, vence: number) {
      mapa.set(clave, { valor, vence });
    },
    async borrar(clave) {
      mapa.delete(clave);
    },
    async vaciar() {
      mapa.clear();
    },
  };
}

let almacenPorDefecto: AlmacenCache = almacenEnMemoria();

/**
 * Reemplaza el almacén compartido (pruebas o un adaptador futuro). Llamarlo al
 * arranque, antes del primer uso: lo ya guardado en el anterior no se migra.
 */
export function usarAlmacenCache(almacen: AlmacenCache): void {
  almacenPorDefecto = almacen;
}

export type CacheCliente<T> = {
  /** El valor vigente, o lo pide. null = no se pudo (no se guarda). */
  obtener(): Promise<T | null>;
  invalidar(): void;
};

const registro = new Map<string, () => void>();

export function crearCacheCliente<T>(opciones: {
  clave: string;
  cargar: () => Promise<T | null>;
  ttlMs?: number;
  ahora?: () => number;
  almacen?: AlmacenCache;
}): CacheCliente<T> {
  const { clave } = opciones;
  if (registro.has(clave)) {
    const mensaje = `cache-cliente: la clave "${clave}" ya está en uso`;
    // En desarrollo el HMR reevalúa módulos: avisar y reemplazar, no tumbar la pantalla.
    if (process.env.NODE_ENV === "development") console.warn(mensaje);
    else throw new Error(mensaje);
  }
  const ttl = opciones.ttlMs ?? 60_000;
  const ahora = opciones.ahora ?? Date.now;
  // Se resuelve en cada uso para respetar `usarAlmacenCache` hecho tras crear la caché.
  const almacen = () => opciones.almacen ?? almacenPorDefecto;

  let generacion = 0;
  let enVuelo: Promise<T | null> | null = null;
  // Los borrados al almacén son asíncronos: la próxima lectura espera al último.
  let pendiente: Promise<void> = Promise.resolve();

  const borrarDelAlmacen = () => {
    pendiente = pendiente.then(() => almacen().borrar(clave)).catch(() => {});
  };

  const invalidar = () => {
    generacion++;
    enVuelo = null;
    borrarDelAlmacen();
  };
  registro.set(clave, invalidar);

  const pedir = (): Promise<T | null> => {
    const mia = generacion;
    const promesa: Promise<T | null> = opciones
      .cargar()
      .catch(() => null)
      .then(async (v) => {
        // Fallo o invalidada mientras volaba: no se guarda.
        if (v !== null && mia === generacion) {
          try {
            await almacen().escribir(clave, v, ahora() + ttl);
          } catch {
            /* un almacén roto no debe tumbar la lectura */
          }
          // Se invalidó mientras se escribía: que no sobreviva el dato viejo.
          if (mia !== generacion) borrarDelAlmacen();
        }
        // La promesa sigue compartida hasta que el valor ya está en el almacén:
        // un lector tardío con almacén lento no dispara otra petición.
        if (enVuelo === promesa) enVuelo = null;
        return v;
      });
    enVuelo = promesa;
    return promesa;
  };

  return {
    async obtener() {
      if (enVuelo) return enVuelo;
      await pendiente;
      if (enVuelo) return enVuelo;
      const entrada = await almacen()
        .leer<T>(clave)
        .catch(() => undefined);
      // Otra lectura pudo arrancar la petición, o invalidarse, mientras se leía.
      if (enVuelo) return enVuelo;
      if (entrada && entrada.vence > ahora()) return entrada.valor;
      return pedir();
    },
    invalidar,
  };
}

/** Cierre de sesión: ninguna caché sobrevive al usuario que la llenó. */
export function vaciarCachesCliente(): void {
  for (const invalidar of registro.values()) invalidar();
}

/** GET de un JSON; null si la respuesta no es 2xx o la red falla. */
export async function cargarJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}
