/**
 * 102 — Coordinador puro de solicitudes paginadas (Pedidos / Envíos).
 *
 * Sin React ni red directa: recibe una función de fetch y decide qué petición
 * sigue vigente. Cada solicitud nueva incrementa la generación; una respuesta
 * de una generación anterior se descarta antes de tocar estado. La referencia
 * estable (`ref`) se guarda para el recorrido de la consulta actual y se puede
 * limpiar explícitamente al reiniciar. Volver a una página ya servida mientras
 * otra está en vuelo reutiliza lo servido e invalida la solicitud anterior.
 */

export type CampoDeLista = "orders" | "items";

export type RespuestaPaginada<T> = {
  orders: T[];
  /** Algunos listados (Movimientos, Inventario) llaman `items` a las filas. */
  items?: T[];
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
  ref?: string | null;
  /** Moneda de la organización, presente en Pedidos. */
  currency?: string;
  /** Facetas del servidor, presentes en Inventario. */
  facetas?: unknown;
};

export type DatosPaginados<T> = RespuestaPaginada<T> & { clave: string };
export type NavegacionPaginada = { clave: string; pagina: number };

export type ResultadoSolicitud<T> =
  | { tipo: "descartada" }
  | { tipo: "error" }
  | { tipo: "referencia" }
  | { tipo: "ok"; respuesta: RespuestaPaginada<T>; servidaHuella: string };

export type InicioSolicitud<T> =
  | { tipo: "reusar" }
  | { tipo: "pendiente"; url: string; huella: string; promesa: Promise<ResultadoSolicitud<T>> };

export type RespuestaHttpLike = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

export type FetchLike = (url: string) => Promise<RespuestaHttpLike | null>;

/** La navegación de una clave nueva siempre arranca en la página 1 (no resucita páginas viejas). */
export function normalizarNavegacion(
  nav: NavegacionPaginada,
  clave: string
): NavegacionPaginada {
  return nav.clave === clave ? nav : { clave, pagina: 1 };
}

/** Huella única de una solicitud servida: consulta + página real + versión. */
export function huellaDeSolicitud(clave: string, pagina: number, version: number): string {
  return `${clave}|${pagina}|${version}`;
}

export class CoordinadorDeLista<T> {
  private generacion = 0;
  private servida = "";
  private referencia: { clave: string; ref: string } | null = null;

  /**
   * `campo` permite reutilizar el coordinador en listados cuya respuesta llama
   * `items` a las filas (Movimientos, Inventario) sin cambiar el contrato de
   * Pedidos y Envíos, que siguen usando `orders`.
   */
  constructor(
    private readonly fetchFn: FetchLike,
    private readonly campo: CampoDeLista = "orders"
  ) {}

  /** Cancela cualquier respuesta en vuelo (navegar, recargar o desmontar). */
  invalidar(): void {
    this.generacion++;
  }

  /** Olvida el corte del recorrido: la próxima solicitud abre una referencia nueva. */
  limpiarReferencia(): void {
    this.referencia = null;
  }

  referenciaActual(): { clave: string; ref: string } | null {
    return this.referencia;
  }

  /**
   * Prepara una solicitud. Si esa huella ya está servida, invalida lo que
   * estuviera en vuelo y responde `reusar` sin pedir nada. Si no, arranca la
   * petición y devuelve su promesa; el resultado solo vale si la generación
   * sigue siendo la misma al resolver.
   */
  preparar(input: {
    clave: string;
    consulta: string;
    limite: number;
    url: string;
    pagina: number;
    version: number;
  }): InicioSolicitud<T> {
    const { clave, consulta, limite, url, pagina, version } = input;
    const huella = huellaDeSolicitud(clave, pagina, version);
    if (this.servida === huella) {
      this.generacion++;
      return { tipo: "reusar" };
    }
    const mia = ++this.generacion;
    const params = new URLSearchParams(consulta);
    params.set("limit", String(limite));
    params.set("pagina", String(pagina));
    // El corte del recorrido se conserva también al volver a páginas anteriores;
    // solo se omite si es otra consulta o si se limpió la referencia al reiniciar.
    if (this.referencia?.clave === clave && this.referencia.ref) {
      params.set("ref", this.referencia.ref);
    }
    const destino = `${url}?${params.toString()}`;
    const promesa = (async (): Promise<ResultadoSolicitud<T>> => {
      const r = await this.fetchFn(destino).catch(() => null);
      if (mia !== this.generacion) return { tipo: "descartada" };
      const cuerpo = r?.ok
        ? await r.json().catch(() => null) as RespuestaPaginada<T> | null
        : await r?.json().catch(() => null) as { error?: { code?: string } } | null;
      if (mia !== this.generacion) return { tipo: "descartada" };
      const lista = cuerpo
        ? (this.campo === "items"
          ? (cuerpo as { items?: unknown }).items
          : (cuerpo as { orders?: unknown }).orders)
        : undefined;
      if (!r?.ok || !cuerpo || !Array.isArray(lista)) {
        const codigo = (cuerpo as { error?: { code?: string } } | null)?.error?.code;
        if (r?.status === 410 || codigo === "referencia_vencida" || codigo === "invalid_ref") {
          this.referencia = null;
          return { tipo: "referencia" };
        }
        return { tipo: "error" };
      }
      const respuesta = { ...cuerpo, orders: lista as T[] } as RespuestaPaginada<T>;
      const servida = huellaDeSolicitud(clave, respuesta.pagina, version);
      this.servida = servida;
      this.referencia = respuesta.ref ? { clave, ref: respuesta.ref } : null;
      return { tipo: "ok", respuesta, servidaHuella: servida };
    })();
    return { tipo: "pendiente", url: destino, huella, promesa };
  }
}
