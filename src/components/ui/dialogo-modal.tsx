"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Diálogo modal reutilizable (portal a `document.body`). Pone el foco dentro al
 * abrir, lo ATRAPA con Tab, lo devuelve a quien lo abrió al cerrar y consume
 * todas las teclas para que un cajón o pantalla de abajo no reaccione a Esc.
 * `role="alertdialog"` para confirmaciones que exigen decidir. Esc y (opcional)
 * el clic en el fondo llaman a `onCerrar`.
 */

const FOCALIZABLES =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function DialogoModal({
  role = "dialog", etiquetadoPor, etiqueta, onCerrar, cerrarConFondo = true, focoInicial, className, children,
}: {
  role?: "dialog" | "alertdialog";
  /** Id del título (preferido) o, si no hay, `etiqueta` como nombre accesible. */
  etiquetadoPor?: string;
  etiqueta?: string;
  onCerrar: () => void;
  cerrarConFondo?: boolean;
  /** Selector del elemento que recibe el foco al abrir; por defecto, el primero. */
  focoInicial?: string;
  className?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    const destino = (focoInicial && panel.current?.querySelector<HTMLElement>(focoInicial))
      || panel.current?.querySelector<HTMLElement>(FOCALIZABLES);
    destino?.focus();
    return () => { if (previo?.isConnected) previo.focus(); };
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function alTeclear(e: React.KeyboardEvent) {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      alCerrar.current();
      return;
    }
    if (e.key !== "Tab") return;
    const nodos = panel.current?.querySelectorAll<HTMLElement>(FOCALIZABLES);
    if (!nodos || nodos.length === 0) { e.preventDefault(); return; }
    const primero = nodos[0]!;
    const ultimo = nodos[nodos.length - 1]!;
    const activo = document.activeElement;
    if (e.shiftKey && (activo === primero || !panel.current?.contains(activo))) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && (activo === ultimo || !panel.current?.contains(activo))) { e.preventDefault(); primero.focus(); }
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" onKeyDown={alTeclear}>
      <div aria-hidden className="absolute inset-0 bg-overlay" onClick={() => { if (cerrarConFondo) alCerrar.current(); }} />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={etiquetadoPor}
        aria-label={etiquetadoPor ? undefined : etiqueta}
        className={cn("relative max-h-full w-full overflow-y-auto rounded-2xl border bg-background shadow-lg", className)}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
