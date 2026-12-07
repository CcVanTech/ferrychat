"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { eliminarArticulo, fijarActivo, fijarActivoDetallado } from "@/components/inventory/acciones-articulo";
import { MENSAJE_SOLO_ADMIN_ACTIVO, MENSAJE_SOLO_ADMIN_ELIMINAR } from "@/server/orders/permisos";
import { resumenEliminacion, type ResultadoEliminacion } from "@/lib/inventario-seleccion";

/**
 * Confirmación de «Eliminar…» para un artículo o para un lote. Explica qué
 * pasará: sin historial se borra; con movimientos o pedidos se desactiva. Con un
 * solo artículo, si el servidor responde 409 se ofrece «Desactivar» aparte.
 */

export type ArticuloAEliminar = { id: string; name: string };

type Paso = "confirmar" | "historial";

export function ConfirmarEliminarDialog({
  articulos,
  onCerrar,
  onTerminado,
}: {
  articulos: readonly ArticuloAEliminar[];
  onCerrar: () => void;
  /** Mensaje de feedback para la pantalla; la pantalla recarga y limpia. */
  onTerminado: (mensaje: string) => void;
}) {
  const unico = articulos.length === 1 ? articulos[0]! : null;
  const [paso, setPaso] = useState<Paso>("confirmar");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const acciones = useRef<HTMLDivElement>(null);
  const tituloId = useId();

  // El primer botón de la fila es «Cancelar» en ambos pasos.
  useEffect(() => {
    acciones.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [paso]);

  async function eliminarUno(a: ArticuloAEliminar) {
    setOcupado(true);
    setMensaje("");
    const r = await eliminarArticulo(a.id);
    setOcupado(false);
    if (r === "eliminado") { onTerminado("Artículo eliminado."); return; }
    if (r === "historial") { setPaso("historial"); return; }
    if (r === "prohibido") { setMensaje(MENSAJE_SOLO_ADMIN_ELIMINAR); return; }
    setMensaje("No se pudo eliminar. Intenta de nuevo.");
  }

  async function desactivarUno(a: ArticuloAEliminar) {
    setOcupado(true);
    setMensaje("");
    const r = await fijarActivoDetallado(a.id, false);
    setOcupado(false);
    if (r.ok) { onTerminado("Artículo desactivado."); return; }
    setMensaje(r.prohibido ? MENSAJE_SOLO_ADMIN_ACTIVO : "No se pudo desactivar. Intenta de nuevo.");
  }

  async function eliminarLote() {
    setOcupado(true);
    setMensaje("");
    let sinPermiso = false;
    const resultados: ResultadoEliminacion[] = await Promise.all(
      articulos.map(async (a): Promise<ResultadoEliminacion> => {
        const r = await eliminarArticulo(a.id);
        if (r === "eliminado") return "eliminado";
        if (r === "prohibido") { sinPermiso = true; return "error"; }
        if (r === "historial") return (await fijarActivo(a.id, false)) ? "desactivado" : "error";
        return "error";
      })
    );
    setOcupado(false);
    onTerminado(sinPermiso ? MENSAJE_SOLO_ADMIN_ELIMINAR : resumenEliminacion(resultados));
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div aria-hidden className="absolute inset-0 bg-overlay" onClick={() => { if (!ocupado) onCerrar(); }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        onKeyDown={(e) => {
          // Esc cierra solo este diálogo, no el cajón de detalle.
          if (e.key === "Escape") {
            e.stopPropagation();
            if (!ocupado) onCerrar();
          }
        }}
        className="relative w-full max-w-[420px] rounded-2xl border bg-background p-5 shadow-lg"
      >
        {unico && paso === "historial" ? (
          <>
            <h2 id={tituloId} className="text-[17px] font-semibold text-foreground">No se puede eliminar {unico.name}</h2>
            <p className="mt-2 text-sm text-text-2">
              Este artículo tiene movimientos o pedidos, así que no se puede borrar. ¿Quieres desactivarlo?
              Dejará de ofrecerse en pedidos, pero conserva su historial.
            </p>
            <div ref={acciones} className="mt-5 flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={ocupado} onClick={() => void desactivarUno(unico)}>
                {ocupado ? "Desactivando…" : "Desactivar"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2 id={tituloId} className="text-[17px] font-semibold text-foreground">
              {unico ? `¿Eliminar ${unico.name}?` : `¿Eliminar ${articulos.length} artículos?`}
            </h2>
            <p className="mt-2 text-sm text-text-2">
              {unico
                ? "Si el artículo no tiene movimientos ni pedidos se borra definitivamente. Si los tiene, se desactiva y conserva su historial."
                : "Los artículos que no tengan movimientos ni pedidos se eliminarán definitivamente; los que sí los tengan se desactivarán y conservarán su historial."}
            </p>
            <div ref={acciones} className="mt-5 flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" variant="destructive" disabled={ocupado}
                onClick={() => void (unico ? eliminarUno(unico) : eliminarLote())}>
                {ocupado ? "Eliminando…" : "Eliminar"}
              </Button>
            </div>
          </>
        )}
        <p role="status" className="mt-3 min-h-[18px] text-[11px] text-text-2">{mensaje}</p>
      </div>
    </div>,
    document.body
  );
}
