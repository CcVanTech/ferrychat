"use client";

import type { ReactNode } from "react";
import { alClicCuerpo } from "@/components/lista/clic-cuerpo";
import { CLASE_RANURA_ESQUINA } from "@/components/ui/boton-puntos";
import { CLASE_ESQUINA, SeleccionEnEsquina } from "@/components/ui/casilla";
import { cn } from "@/lib/utils";

/**
 * Contacto marcable. Reposo: «⋮» arriba a la derecha; con selección, la casilla
 * ocupa esa misma esquina. Tocar el cuerpo marca. Marcar NO cambia la campaña
 * ni la audiencia.
 */
export function TarjetaContacto({ nombre, marcado, enSeleccion, onAlternar, menu, children }: {
  nombre: string;
  marcado: boolean;
  enSeleccion: boolean;
  onAlternar: () => void;
  menu: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li
      className="tarjeta-lista relative flex min-w-0 cursor-pointer flex-col items-start gap-1 rounded-2xl border bg-card px-3 py-2.5"
      data-seleccionada={marcado ? "" : undefined}
      onClick={(e) => alClicCuerpo(e, onAlternar)}
    >
      <SeleccionEnEsquina checked={marcado} onChange={onAlternar} etiqueta={`Marcar a ${nombre}`} visible={enSeleccion} />
      {/* Con la casilla enfocada o en selección, el «⋮» se aparta de la esquina. */}
      <div className={cn(CLASE_ESQUINA, CLASE_RANURA_ESQUINA, "peer-has-[:focus-visible]:opacity-0", enSeleccion && "invisible")}>{menu}</div>
      <p className="min-h-6 w-full break-words pr-10 text-sm font-semibold">{nombre}</p>
      {children}
    </li>
  );
}
