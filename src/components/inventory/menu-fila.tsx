"use client";

import { useRef, useState } from "react";
import { ArrowUpDown, MoreHorizontal, PackagePlus, Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ITEM_MENU, MenuFlotante, SeparadorMenu } from "@/components/inventory/menu-flotante";

const ICONO = "h-4 w-4 shrink-0 text-text-3";

/**
 * «⋯» de un artículo (tabla, lista y tarjetas). El clic no llega a la fila: abrir
 * el menú no abre el cajón. El botón queda fuera del botón de la fila (no se anidan).
 */

export function MenuFila({
  nombre,
  activo,
  puedeAdministrar,
  onEditar,
  onAjustar,
  onReponer,
  onAlternarActivo,
  onEliminar,
  className,
}: {
  nombre: string;
  activo: boolean;
  puedeAdministrar: boolean;
  onEditar: () => void;
  onAjustar: () => void;
  onReponer: () => void;
  onAlternarActivo: () => void;
  onEliminar: () => void;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);

  function elegir(accion: () => void) {
    return () => { setAbierto(false); accion(); };
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={`Opciones de ${nombre}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={(e) => { e.stopPropagation(); setAbierto((v) => !v); }}
        className={cn(
          "grid h-9 w-9 place-items-center rounded-md text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft md:h-8 md:w-8",
          abierto && "bg-secondary text-foreground",
          className
        )}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <MenuFlotante ancla={boton.current} etiqueta={`Opciones de ${nombre}`} ancho={200} onCerrar={() => setAbierto(false)}>
          <OpcionesFila activo={activo} puedeAdministrar={puedeAdministrar} onEditar={elegir(onEditar)}
            onAjustar={elegir(onAjustar)} onReponer={elegir(() => { boton.current?.focus(); onReponer(); })}
            onAlternarActivo={elegir(onAlternarActivo)} onEliminar={elegir(onEliminar)} />
        </MenuFlotante>
      )}
    </>
  );
}

/** Las opciones del menú; solo un administrador ve Desactivar/Reactivar y Eliminar (decisión del dueño). */
export function OpcionesFila({
  activo, puedeAdministrar, onEditar, onAjustar, onReponer, onAlternarActivo, onEliminar,
}: {
  activo: boolean;
  puedeAdministrar: boolean;
  onEditar: () => void;
  onAjustar: () => void;
  onReponer: () => void;
  onAlternarActivo: () => void;
  onEliminar: () => void;
}) {
  return (
    <>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")} onClick={onEditar}>
            <Pencil className={ICONO} strokeWidth={1.8} aria-hidden />Editar
          </button>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")} onClick={onAjustar}>
            <ArrowUpDown className={ICONO} strokeWidth={1.8} aria-hidden />Ajustar existencia
          </button>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")} onClick={onReponer}>
            <PackagePlus className={ICONO} strokeWidth={1.8} aria-hidden />Reponer
          </button>
          {puedeAdministrar && (
            <>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")} onClick={onAlternarActivo}>
            {activo
              ? <PowerOff className={ICONO} strokeWidth={1.8} aria-hidden />
              : <Power className={ICONO} strokeWidth={1.8} aria-hidden />}
            {activo ? "Desactivar" : "Reactivar"}
          </button>
          <SeparadorMenu />
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5 text-danger-text")} onClick={onEliminar}>
            <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />Eliminar…
          </button>
            </>
          )}
    </>
  );
}
