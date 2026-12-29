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
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

type NodoPlegable = { tagName: string; open?: boolean; parentElement: NodoPlegable | null };

/** Dentro de un `<details>` cerrado solo su propio `<summary>` recibe foco. */
export function ocultoPorPlegado(nodo: NodoPlegable): boolean {
  for (let hijo = nodo, padre = nodo.parentElement; padre; hijo = padre, padre = padre.parentElement) {
    if (padre.tagName === "DETAILS" && !padre.open && hijo.tagName !== "SUMMARY") return true;
  }
  return false;
}

export function focalizables(panel: HTMLElement | null): HTMLElement[] {
  return Array.from(panel?.querySelectorAll<HTMLElement>(FOCALIZABLES) ?? [])// `hidden`/`inert`: lo plegado de `SeccionPlegable`.
    .filter((n) => !ocultoPorPlegado(n) && !n.closest("[hidden],[inert]"));
}

export function DialogoModal({
  role = "dialog", etiquetadoPor, etiqueta, onCerrar, cerrarConFondo = true, focoInicial, pantallaCompleta = false,
  pantallaCompletaMovil = false, scrollEnPanel = true, className, children,
}: {
  /** Ocupa toda la pantalla (sin margen ni esquinas), respetando las zonas seguras. */
  pantallaCompleta?: boolean;
  /** En móvil ocupa toda la pantalla; desde `sm` vuelve a ser diálogo centrado. */
  pantallaCompletaMovil?: boolean;
  /** `false` cuando el cuerpo interno hace el scroll (cabecera y pie fijos). */
  scrollEnPanel?: boolean;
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
      || focalizables(panel.current)[0];
    destino?.focus();
    return () => { if (previo?.isConnected) previo.focus(); };
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bloquea el scroll del fondo mientras el diálogo está abierto (admite anidados).
  useEffect(() => {
    const previo = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previo; };
  }, []);

  function alTeclear(e: React.KeyboardEvent) {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      alCerrar.current();
      return;
    }
    if (e.key !== "Tab") return;
    const nodos = focalizables(panel.current);
    if (nodos.length === 0) { e.preventDefault(); return; }
    const primero = nodos[0]!;
    const ultimo = nodos[nodos.length - 1]!;
    const activo = document.activeElement;
    if (e.shiftKey && (activo === primero || !nodos.includes(activo as HTMLElement))) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && (activo === ultimo || !panel.current?.contains(activo))) { e.preventDefault(); primero.focus(); }
  }

  return createPortal(
    <div className={cn("fixed inset-0 z-[80] flex items-center justify-center",
      pantallaCompleta ? "p-0" : pantallaCompletaMovil ? "p-0 sm:p-4" : "p-4")} onKeyDown={alTeclear}>
      <div aria-hidden className="absolute inset-0 bg-overlay" onClick={() => { if (cerrarConFondo) alCerrar.current(); }} />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={etiquetadoPor}
        aria-label={etiquetadoPor ? undefined : etiqueta}
        className={cn(
          "relative max-h-full w-full bg-background",
          scrollEnPanel ? "overflow-y-auto" : "overflow-hidden",
          pantallaCompleta
            ? "h-full rounded-none border-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
            : pantallaCompletaMovil
              ? "h-[100dvh] max-h-none rounded-none border-0 pt-[env(safe-area-inset-top)] sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl sm:border sm:shadow-lg sm:pt-0"
              : "rounded-2xl border shadow-lg",
          className
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
