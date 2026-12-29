"use client";

import { Folder } from "lucide-react";
import { iconoDeCategoria } from "@/lib/inventario-iconos";
import { tipoIconoFamilia } from "@/lib/familias-icono";
import { cn } from "@/lib/utils";

/**
 * 096 — Ícono opcional de una familia, junto a su nombre. Es decorativo:
 * siempre `aria-hidden` para que el nombre y las acciones conserven su
 * etiqueta accesible. Si la familia no tiene ícono (o guarda un valor viejo
 * desconocido), cae a una carpeta neutra.
 */
export function IconoFamilia({
  icono, className, tamano = "h-[18px] w-[18px]",
}: {
  icono?: string | null;
  className?: string;
  tamano?: string;
}) {
  const tipo = tipoIconoFamilia(icono);
  if (tipo === "icono" && icono) {
    const Icono = iconoDeCategoria(icono);
    if (Icono) {
      return (
        <span aria-hidden="true" data-icono-familia="icono"
          className={cn("inline-grid shrink-0 place-items-center leading-none text-text-2", className)}>
          <Icono className={tamano} strokeWidth={1.8} aria-hidden />
        </span>
      );
    }
  }
  if (tipo === "emoji" && icono) {
    return (
      <span aria-hidden="true" data-icono-familia="emoji"
        className={cn("inline-grid shrink-0 place-items-center text-[17px] leading-none", className)}>
        {icono}
      </span>
    );
  }
  return (
    <span aria-hidden="true" data-icono-familia="ninguno"
      className={cn("inline-grid shrink-0 place-items-center leading-none text-text-3", className)}>
      <Folder className={tamano} strokeWidth={1.7} aria-hidden />
    </span>
  );
}
