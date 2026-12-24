import { sesionDeCabeceras } from "@/lib/auth/session";
import { subscribe, type SseEvent } from "@/server/events/bus";
import { permisosSse, PERMISO_EVENTO } from "@/server/events/sesion";
import { registrarErrorSeguro } from "@/lib/log-seguro";

/**
 * Canal SSE de la bandeja (contrato sse.md).
 * Headers exactos + heartbeat ~25s para sobrevivir detrás de Caddy/Traefik.
 * El servidor no garantiza replay: el cliente hace catch-up con `since=`.
 */
export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;
/** Tope de eventos esperando revalidación; al pasarlo se cierra y el cliente relee. */
const MAX_PENDIENTES = 1000;
const encoder = new TextEncoder();

async function autorizar(req: Request) {
  try {
    const sesion = await sesionDeCabeceras(req.headers);
    if (!sesion) return new Response("No autenticado", { status: 401 });
    const permisos = await permisosSse(sesion);
    if (!permisos.size) return new Response("No tienes acceso a eventos", { status: 403 });
    return { sesion, permisos };
  } catch (err) {
    registrarErrorSeguro("[sse] error al autenticar", err);
    return new Response(null, { status: 500 });
  }
}

/** Comprobación de reconexión sin abrir otro stream. */
export async function HEAD(req: Request) {
  const estado = await autorizar(req);
  return new Response(null, {
    status: estado instanceof Response ? estado.status : 204,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(req: Request) {
  const apertura = await autorizar(req);
  if (apertura instanceof Response) return apertura;
  const { sesion: inicial, permisos: permisosIniciales } = apertura;
  const { organizationId, userId } = inicial;
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let cerrado = false;
      const pendientes: SseEvent[] = [];
      let revisando = false;
      let latido = false;
      const send = (chunk: string) => {
        if (cerrado) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup?.();
        }
      };

      send(`: conectado\n\n`);

      /**
       * Relee el acceso DESPUÉS de tomar el lote: nada publicado tras una
       * revocación sale, y una ráfaga cuesta una sola lectura.
       */
      async function drenar() {
        if (revisando) return;
        revisando = true;
        while (!cerrado && (pendientes.length || latido)) {
          const lote = pendientes.splice(0);
          const ping = latido;
          latido = false;
          const vigente = await autorizar(req);
          if (cerrado) return;
          if (vigente instanceof Response ||
              vigente.sesion.userId !== userId || vigente.sesion.organizationId !== organizationId ||
              Boolean(inicial.efectivos) !== Boolean(vigente.sesion.efectivos) ||
              [...permisosIniciales].some((p) => !vigente.permisos.has(p))) {
            return cleanup?.();
          }
          if (ping) send(": ping\n\n");
          for (const evento of lote) {
            if (permisosIniciales.has(PERMISO_EVENTO[evento.type])) {
              send(`event: ${evento.type}\nid: ${Date.now()}\ndata: ${JSON.stringify(evento.data)}\n\n`);
            }
          }
        }
        revisando = false;
      }
      const revisar = () => void drenar().catch(() => cleanup?.());

      const unsubscribe = subscribe(organizationId, (evento) => {
        if (pendientes.push(evento) > MAX_PENDIENTES) return cleanup?.();
        revisar();
      });
      const heartbeat = setInterval(() => {
        latido = true;
        revisar();
      }, HEARTBEAT_MS);
      const alAbortar = () => cleanup?.();

      cleanup = () => {
        if (cerrado) return;
        cerrado = true;
        clearInterval(heartbeat);
        unsubscribe();
        req.signal.removeEventListener("abort", alAbortar);
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      };

      req.signal.addEventListener("abort", alAbortar, { once: true });
      if (req.signal.aborted) cleanup();
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    },
  });
}
