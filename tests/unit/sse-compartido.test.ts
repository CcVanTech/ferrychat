import { describe, expect, it, vi } from "vitest";
import { crearHub, type FuenteSse } from "@/lib/sse-compartido";

class Fuente implements FuenteSse {
  readyState = 0;
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  cerrada = false;
  oyentes = new Map<string, (ev: { data: string }) => void>();
  addEventListener(tipo: string, fn: (ev: { data: string }) => void) {
    this.oyentes.set(tipo, fn);
  }
  close() {
    this.cerrada = true;
    this.readyState = 2;
  }
  abrir() {
    this.readyState = 1;
    this.onopen?.();
  }
  emitir(tipo: string, data: unknown) {
    this.oyentes.get(tipo)?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
  }
}

function armar() {
  const fuentes: Fuente[] = [];
  const entorno = new Map<string, () => void>();
  const estado = { abierta: vi.fn(), caida: vi.fn(), quitar: vi.fn() };
  const reintentos: (() => void)[] = [];
  const hub = crearHub({
    crearFuente: () => {
      const f = new Fuente();
      fuentes.push(f);
      return f;
    },
    esperaReintento: () => 10,
    registrarConexion: () => estado,
    entorno: {
      escuchar(ev, fn) {
        entorno.set(ev, fn);
        return () => entorno.delete(ev);
      },
    },
    setTimeout: (fn) => {
      reintentos.push(fn);
      return reintentos.length;
    },
    clearTimeout: () => {},
  });
  return { hub, fuentes, entorno, estado, reintentos };
}

describe("sse-compartido", () => {
  it("abre una sola conexión para varios suscriptores y cierra con el último", () => {
    const { hub, fuentes, estado } = armar();
    const a = hub.suscribir(() => ({}));
    const b = hub.suscribir(() => ({}));
    expect(fuentes).toHaveLength(1);
    expect(hub.suscriptores()).toBe(2);
    a();
    expect(fuentes[0]!.cerrada).toBe(false);
    b();
    expect(fuentes[0]!.cerrada).toBe(true);
    expect(estado.quitar).toHaveBeenCalledTimes(1);
    // Se puede volver a suscribir: nueva conexión.
    hub.suscribir(() => ({}));
    expect(fuentes).toHaveLength(2);
  });

  it("reparte cada evento a todos los manejadores vigentes e ignora JSON malformado", () => {
    const { hub, fuentes } = armar();
    const nuevoA = vi.fn();
    const nuevoB = vi.fn();
    hub.suscribir(() => ({ onMessageNew: nuevoA }));
    hub.suscribir(() => ({ onMessageNew: nuevoB, onLabRun: vi.fn() }));
    fuentes[0]!.emitir("message.new", { conversationId: "c1" });
    fuentes[0]!.emitir("message.new", "{roto");
    expect(nuevoA).toHaveBeenCalledTimes(1);
    expect(nuevoB).toHaveBeenCalledWith({ conversationId: "c1" });
  });

  it("un manejador que lanza no corta a los demás", () => {
    const { hub, fuentes } = armar();
    const ok = vi.fn();
    hub.suscribir(() => ({
      onNoteNew: () => {
        throw new Error("x");
      },
    }));
    hub.suscribir(() => ({ onNoteNew: ok }));
    fuentes[0]!.emitir("note.new", { conversationId: "c" });
    expect(ok).toHaveBeenCalled();
  });

  it("tras un error y reapertura avisa onReconnect a todos, no en la conexión inicial", () => {
    const { hub, fuentes, estado } = armar();
    const r1 = vi.fn();
    const r2 = vi.fn();
    hub.suscribir(() => ({ onReconnect: r1 }));
    hub.suscribir(() => ({ onReconnect: r2 }));
    fuentes[0]!.abrir();
    expect(r1).not.toHaveBeenCalled();
    fuentes[0]!.onerror?.();
    expect(estado.caida).toHaveBeenCalled();
    fuentes[0]!.abrir();
    expect(r1).toHaveBeenCalledTimes(1);
    expect(r2).toHaveBeenCalledTimes(1);
    expect(estado.abierta).toHaveBeenCalled();
  });

  it("si el servidor cierra la conexión, reabre con espera", () => {
    const { hub, fuentes, reintentos } = armar();
    hub.suscribir(() => ({}));
    fuentes[0]!.readyState = 2;
    fuentes[0]!.onerror?.();
    expect(reintentos).toHaveLength(1);
    reintentos[0]!();
    expect(fuentes).toHaveLength(2);
    expect(fuentes[0]!.cerrada).toBe(true);
  });

  it("al volver la red reabre si no está abierta y pide catch-up si sobrevivió", () => {
    const { hub, fuentes, entorno } = armar();
    const rec = vi.fn();
    hub.suscribir(() => ({ onReconnect: rec }));
    fuentes[0]!.abrir();
    entorno.get("offline")!();
    entorno.get("online")!();
    expect(fuentes).toHaveLength(1);
    expect(rec).toHaveBeenCalledTimes(1);
    fuentes[0]!.readyState = 2;
    entorno.get("visible")!();
    expect(fuentes).toHaveLength(2);
  });

  it("al cerrar quita los oyentes del entorno", () => {
    const { hub, entorno } = armar();
    const baja = hub.suscribir(() => ({}));
    expect(entorno.size).toBe(3);
    baja();
    expect(entorno.size).toBe(0);
  });
});
