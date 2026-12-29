"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * 080 — Confirmación modal de Pedidos (cancelar, reabrir). Sustituye a
 * `window.confirm`. Lleva el foco al botón de cancelar (la opción segura),
 * atrapa Tab, cierra con Esc y devuelve el foco a quien lo abrió. Como el
 * cajón escucha Esc en `document`, aquí se intercepta en captura para que un
 * Esc cierre solo el diálogo y no también el cajón.
 */
const FOCALIZABLES = "button:not([disabled]),select:not([disabled])";

export function ConfirmDialog({
  titulo, children, etiquetaConfirmar, etiquetaOcupado = "Un momento…", destructivo = false, ocupado = false, onCancelar, onConfirmar, etiquetaSecundaria, onSecundaria, capa = "z-[70]",
}: {
  /** Capa del diálogo; súbela si se abre sobre otro modal (p. ej. `z-[90]`). */
  capa?: string;
  /** Texto del botón mientras la petición está en vuelo («Cancelando…»). */
  etiquetaOcupado?: string;
  titulo: string;
  children: ReactNode;
  etiquetaConfirmar: string;
  destructivo?: boolean;
  ocupado?: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
  /** Tercera salida opcional (p. ej. «Salir»), entre «Volver» y la confirmación. Esc y «Volver» siguen cancelando. */
  etiquetaSecundaria?: string;
  onSecundaria?: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const alCancelar = useRef(onCancelar);
  alCancelar.current = onCancelar;
  const estaOcupado = useRef(ocupado);
  estaOcupado.current = ocupado;

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>("[data-inicial]")?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!estaOcupado.current) alCancelar.current();
        return;
      }
      if (e.key !== "Tab") return;
      e.stopPropagation();
      const nodos = panelRef.current?.querySelectorAll<HTMLElement>(FOCALIZABLES);
      if (!nodos || nodos.length === 0) { e.preventDefault(); return; }
      const primero = nodos[0]!;
      const ultimo = nodos[nodos.length - 1]!;
      const activo = document.activeElement;
      if (e.shiftKey && (activo === primero || !panelRef.current?.contains(activo))) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (activo === ultimo || !panelRef.current?.contains(activo))) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", alTeclear, true);
    return () => {
      document.removeEventListener("keydown", alTeclear, true);
      if (previo?.isConnected) previo.focus();
    };
  }, []);

  return (
    <div
      className={cn("fixed inset-0 flex items-center justify-center bg-overlay p-4", capa)}
      onClick={ocupado ? undefined : onCancelar}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="w-full max-w-md rounded-lg border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1 font-semibold">{titulo}</h3>
        <div className="text-[13px] leading-relaxed text-text-2">{children}</div>
        <div className="mt-4 flex justify-end gap-2">
          <Button data-inicial variant="ghost" disabled={ocupado} onClick={onCancelar}>Volver</Button>
          {etiquetaSecundaria && onSecundaria && <Button variant="outline" disabled={ocupado} onClick={onSecundaria}>{etiquetaSecundaria}</Button>}
          <Button variant={destructivo ? "destructive" : "default"} disabled={ocupado} onClick={onConfirmar}>
            {ocupado ? etiquetaOcupado : etiquetaConfirmar}
          </Button>
        </div>
      </div>
    </div>
  );
}
