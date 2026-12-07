"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Menú de engranaje en la cabecera del cajón de un artículo: «Editar» lleva a la
 * sección de precio, IVA y mínimo; «Eliminar» pide confirmación. Si el artículo
 * tiene movimientos o pedidos no se borra: se ofrece desactivarlo.
 */

export type ArticuloMenu = { id: string; name: string };

const ITEM_MENU =
  "flex w-full items-center rounded-sm px-2.5 py-1.5 text-left text-[13px] font-medium hover:bg-accent focus-visible:bg-accent focus-visible:outline-none";

export function MenuArticulo({
  articulo,
  onEditar,
  onEliminado,
  onDesactivado,
}: {
  articulo: ArticuloMenu;
  onEditar: () => void;
  onEliminado: () => void;
  onDesactivado: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const envoltura = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const primeraOpcion = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (e.target instanceof Node && envoltura.current?.contains(e.target)) return;
      setAbierto(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);

  useEffect(() => {
    if (abierto) primeraOpcion.current?.focus();
  }, [abierto]);

  function editar() {
    setAbierto(false);
    onEditar();
  }

  function pedirEliminar() {
    setAbierto(false);
    setEliminando(true);
  }

  return (
    <div ref={envoltura} className="relative"
      onKeyDown={(e) => {
        // Esc cierra solo el menú; el cajón debajo no debe cerrarse con él.
        if (e.key === "Escape" && abierto) {
          e.stopPropagation();
          setAbierto(false);
          boton.current?.focus();
        }
      }}>
      <button
        ref={boton}
        type="button"
        aria-label="Opciones del artículo"
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-md border bg-background text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
      >
        <Settings className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <div role="menu" aria-label="Opciones del artículo"
          className="absolute right-0 top-full z-20 mt-1 w-40 rounded-md border bg-popover p-1 text-popover-foreground shadow-pop">
          <button ref={primeraOpcion} type="button" role="menuitem" onClick={editar} className={ITEM_MENU}>
            Editar
          </button>
          <button type="button" role="menuitem" onClick={pedirEliminar} className={cn(ITEM_MENU, "text-danger-text")}>
            Eliminar
          </button>
        </div>
      )}
      {eliminando && (
        <DialogoEliminar
          articulo={articulo}
          onCerrar={() => { setEliminando(false); boton.current?.focus(); }}
          onEliminado={() => { setEliminando(false); onEliminado(); }}
          onDesactivado={() => { setEliminando(false); onDesactivado(); }}
        />
      )}
    </div>
  );
}

type Paso = "confirmar" | "historial";

function DialogoEliminar({
  articulo,
  onCerrar,
  onEliminado,
  onDesactivado,
}: {
  articulo: ArticuloMenu;
  onCerrar: () => void;
  onEliminado: () => void;
  onDesactivado: () => void;
}) {
  const [paso, setPaso] = useState<Paso>("confirmar");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const acciones = useRef<HTMLDivElement>(null);
  const tituloId = useId();

  // El primer botón de la fila es «Cancelar» en ambos pasos.
  useEffect(() => {
    acciones.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [paso]);

  async function eliminar() {
    setOcupado(true);
    setMensaje("");
    const response = await fetch(`/api/inventory/${articulo.id}`, { method: "DELETE" }).catch(() => null);
    setOcupado(false);
    if (response?.ok) { onEliminado(); return; }
    if (response?.status === 409) { setPaso("historial"); return; }
    setMensaje("No se pudo eliminar. Intenta de nuevo.");
  }

  async function desactivar() {
    setOcupado(true);
    setMensaje("");
    const response = await fetch(`/api/inventory/${articulo.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ active: false }),
    }).catch(() => null);
    setOcupado(false);
    if (response?.ok) { onDesactivado(); return; }
    setMensaje("No se pudo desactivar. Intenta de nuevo.");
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
        className="relative w-full max-w-[400px] rounded-2xl border bg-background p-5 shadow-lg"
      >
        {paso === "confirmar" ? (
          <>
            <h2 id={tituloId} className="text-[17px] font-semibold text-foreground">¿Eliminar {articulo.name}?</h2>
            <p className="mt-2 text-sm text-text-2">Se quita del catálogo. Esta acción no se puede deshacer.</p>
            <div ref={acciones} className="mt-5 flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" variant="destructive" disabled={ocupado} onClick={() => void eliminar()}>
                {ocupado ? "Eliminando…" : "Eliminar"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2 id={tituloId} className="text-[17px] font-semibold text-foreground">No se puede eliminar {articulo.name}</h2>
            <p className="mt-2 text-sm text-text-2">
              Este artículo tiene movimientos o pedidos, así que no se puede borrar. ¿Quieres desactivarlo?
              Dejará de ofrecerse en pedidos, pero conserva su historial.
            </p>
            <div ref={acciones} className="mt-5 flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={ocupado} onClick={() => void desactivar()}>
                {ocupado ? "Desactivando…" : "Desactivar"}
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
