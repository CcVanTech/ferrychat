"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, EllipsisVertical } from "lucide-react";
import { ITEM_MENU, MenuFlotante } from "@/components/inventory/menu-flotante";
import { CLASE_BOTON_PUNTOS } from "@/components/ui/boton-puntos";
import { cn } from "@/lib/utils";

/** «⋮» de una tarjeta de Campañas. `children` recibe cómo cerrar (y devolver el foco al botón). */
export function MenuPuntos({ etiqueta, ancho = 260, onAbierto, children }: {
  etiqueta: string;
  ancho?: number;
  onAbierto?: (abierto: boolean) => void;
  children: (cerrar: () => void) => ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cambiar = (v: boolean) => { setAbierto(v); onAbierto?.(v); };
  const cerrar = () => { boton.current?.focus({ preventScroll: true }); cambiar(false); };

  // `MenuFlotante` enfoca antes de hacerse visible y el foco no entra: se repite en el siguiente cuadro.
  useEffect(() => {
    if (!abierto) return;
    const cuadro = requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(cuadro);
  }, [abierto]);

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => cambiar(!abierto)}
        className={CLASE_BOTON_PUNTOS}
      >
        <EllipsisVertical className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <MenuFlotante ancla={boton.current} etiqueta={etiqueta} ancho={ancho} onCerrar={() => cambiar(false)}>
          <div ref={panel} className="max-h-[60dvh] overflow-y-auto">{children(cerrar)}</div>
        </MenuFlotante>
      )}
    </>
  );
}

const CLASE_ITEM = cn(ITEM_MENU, "!min-h-11");

export function OpcionMenu({ onClick, peligro, children }: { onClick: () => void; peligro?: boolean; children: ReactNode }) {
  return (
    <button type="button" role="menuitem" className={cn(CLASE_ITEM, peligro && "text-danger-text")} onClick={onClick}>
      {children}
    </button>
  );
}

export function OpcionMarcable({ marcada, onClick, children }: { marcada: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={marcada} className={CLASE_ITEM} onClick={onClick}>
      <span className="min-w-0 flex-1">{children}</span>
      {marcada && <Check className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden />}
    </button>
  );
}
