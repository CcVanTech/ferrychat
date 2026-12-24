/**
 * Conexión SSE única por pestaña, compartida por todos los `useEvents`.
 *
 * Antes cada hook abría su propio `EventSource` (la barra y la bandeja = dos
 * conexiones por pestaña). Aquí hay una sola, con conteo de suscriptores: se
 * abre con el primero, reparte cada evento a todos y se cierra con el último.
 * La lógica de reconexión (056 · D6) es la misma de siempre: reabrir con
 * espera creciente si el servidor la cierra, y en el momento al volver la red
 * o la página al frente; tras reconectar se avisa `onReconnect` a todos para
 * el catch-up con `since=`. Sin dependencias de React ni del DOM: se prueba
 * con fuentes y entorno falsos.
 */

/** Tipo de evento SSE → nombre del manejador que lo recibe. */
export const EVENTO_A_MANEJADOR = {
  "message.new": "onMessageNew",
  "message.status": "onMessageStatus",
  "message.media": "onMessageMedia",
  "message.updated": "onMessageUpdated",
  "note.new": "onNoteNew",
  "note.deleted": "onNoteDeleted",
  "reaction.updated": "onReactionUpdated",
  "conversation.updated": "onConversationUpdated",
  "conversation.deleted": "onConversationDeleted",
  "lab.run": "onLabRun",
  "booking.updated": "onBookingUpdated",
  "pipeline.updated": "onPipelineUpdated",
} as const;

const ABIERTA = 1;
const CERRADA = 2;

export type FuenteSse = {
  readyState: number;
  onerror: (() => void) | null;
  onopen: (() => void) | null;
  addEventListener(type: string, fn: (ev: { data: string }) => void): void;
  close(): void;
};

export type EstadoConexion = { abierta: () => void; caida: () => void; quitar: () => void };

export type EntornoSse = {
  /** Escucha un evento del entorno (online, offline, visibilitychange). */
  escuchar(evento: "online" | "offline" | "visible", fn: () => void): () => void;
};

export type DepsHub = {
  crearFuente: () => FuenteSse;
  /** EventSource no expone el estado HTTP; un HEAD separa revocación de un corte. */
  accesoDenegado?: () => Promise<boolean>;
  esperaReintento: (intento: number) => number;
  registrarConexion: (reintentar: () => void) => EstadoConexion;
  entorno: EntornoSse;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (t: unknown) => void;
};

type Manejadores = Partial<Record<string, ((data: never) => void) | undefined>> & {
  onReconnect?: () => void;
};

export type Hub = {
  /** Suscribe; `obtener` se lee en cada evento (siempre los manejadores vivos). */
  suscribir(obtener: () => Manejadores): () => void;
  /** Cuántos suscriptores hay (para pruebas). */
  suscriptores(): number;
};

export function crearHub(deps: DepsHub): Hub {
  const suscriptores = new Set<() => Manejadores>();
  const prog = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const quitarProg = deps.clearTimeout ?? ((t) => clearTimeout(t as never));

  let fuente: FuenteSse | null = null;
  let hadError = false;
  let intento = 0;
  let espera: unknown = null;
  let activo = false;
  let accesoRetirado = false;
  let estado: EstadoConexion | null = null;
  let soltarEntorno: (() => void)[] = [];

  const aTodos = (fn: (m: Manejadores) => void) => {
    for (const obtener of [...suscriptores]) {
      try {
        fn(obtener());
      } catch {
        // un manejador que falla no corta a los demás
      }
    }
  };

  const conectar = () => {
    if (!activo || accesoRetirado) return;
    if (espera) quitarProg(espera);
    espera = null;
    fuente?.close();
    const es = deps.crearFuente();
    fuente = es;

    for (const [tipo, nombre] of Object.entries(EVENTO_A_MANEJADOR)) {
      es.addEventListener(tipo, (ev) => {
        let data: unknown;
        try {
          data = JSON.parse(ev.data);
        } catch {
          return; // evento malformado: ignorar
        }
        aTodos((m) => m[nombre]?.(data as never));
      });
    }

    es.onerror = () => {
      if (es !== fuente) return;
      hadError = true;
      estado?.caida();
      // CERRADA: el navegador ya no va a reintentar. Se reabre con espera.
      if (es.readyState === CERRADA && !espera) {
        const programar = () => {
          if (activo && es === fuente && !espera && !accesoRetirado) {
            espera = prog(conectar, deps.esperaReintento(intento++));
          }
        };
        if (!deps.accesoDenegado) return programar();
        void deps.accesoDenegado().then((denegado) => {
          if (es !== fuente) return;
          if (denegado) {
            accesoRetirado = true;
            estado?.quitar();
            estado = null;
          } else {
            programar();
          }
        }, programar);
      }
    };
    es.onopen = () => {
      if (es !== fuente) return;
      intento = 0;
      estado?.abierta();
      if (hadError) {
        hadError = false;
        aTodos((m) => m.onReconnect?.());
      }
    };
  };

  // Reabrir ya, si no está abierta (la red volvió, la página volvió al frente,
  // o el operador pidió «Reintentar ahora»).
  const reabrirSiHaceFalta = () => {
    if (fuente?.readyState === ABIERTA) {
      // La conexión sobrevivió al corte, pero lo que llegó mientras tanto pudo
      // no releerse (las peticiones fallaron sin red): puesta al día.
      if (hadError) {
        hadError = false;
        estado?.abierta();
        aTodos((m) => m.onReconnect?.());
      }
      return;
    }
    hadError = true;
    intento = 0;
    conectar();
  };
  const sinRed = () => {
    hadError = true;
    estado?.caida();
  };

  const arrancar = () => {
    activo = true;
    accesoRetirado = false;
    hadError = false;
    intento = 0;
    estado = deps.registrarConexion(reabrirSiHaceFalta);
    conectar();
    soltarEntorno = [
      deps.entorno.escuchar("online", reabrirSiHaceFalta),
      deps.entorno.escuchar("offline", sinRed),
      deps.entorno.escuchar("visible", reabrirSiHaceFalta),
    ];
  };

  const parar = () => {
    activo = false;
    if (espera) quitarProg(espera);
    espera = null;
    fuente?.close();
    fuente = null;
    estado?.quitar();
    estado = null;
    for (const soltar of soltarEntorno) soltar();
    soltarEntorno = [];
  };

  return {
    suscribir(obtener) {
      suscriptores.add(obtener);
      if (suscriptores.size === 1) arrancar();
      let vivo = true;
      return () => {
        if (!vivo) return;
        vivo = false;
        suscriptores.delete(obtener);
        if (suscriptores.size === 0) parar();
      };
    },
    suscriptores: () => suscriptores.size,
  };
}
