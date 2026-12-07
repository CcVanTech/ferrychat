"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { CLASES_PALETA, inicialesDe } from "@/lib/monograma";
import { iconoDeCategoria } from "@/lib/inventario-iconos";
import { vistaPrevia } from "@/lib/vista-previa-articulo";

/**
 * Vista previa de un artículo. Cadena de respaldo (081): foto → ícono de la
 * categoría → monograma (iniciales). Ícono y monograma van sobre un mosaico de
 * color estable derivado del nombre. Si la foto falla al cargar, cae un paso.
 *
 * Es decorativa: el nombre del artículo siempre va al lado, así que no
 * aporta nada a un lector de pantalla.
 */

export type TamanoMiniatura = "xs" | "sm" | "lg";

const TAMANOS: Record<TamanoMiniatura, string> = {
  xs: "h-10 w-10 shrink-0 rounded-md text-[13px]",
  sm: "h-14 w-14 shrink-0 rounded-lg text-lg",
  lg: "aspect-[4/3] w-full border-0 border-b text-4xl",
};

/** Ícono legible en los tres tamaños (40, 56 px y mosaico 4:3). */
const TAMANO_ICONO: Record<TamanoMiniatura, string> = {
  xs: "h-5 w-5",
  sm: "h-7 w-7",
  lg: "h-14 w-14",
};

export function MiniaturaArticulo({
  nombre,
  imagenUrl,
  icono,
  tamano,
  className,
}: {
  nombre: string;
  imagenUrl?: string | null;
  /** Clave del ícono de la categoría del artículo (o `null`). */
  icono?: string | null;
  tamano: TamanoMiniatura;
  className?: string;
}) {
  // La foto que ya falló no se vuelve a pedir: se resuelve la cadena sin ella.
  const [rota, setRota] = useState<string | null>(null);
  const vista = vistaPrevia({ imagenUrl: imagenUrl && rota !== imagenUrl ? imagenUrl : null, icono, nombre });
  const base = cn("relative flex select-none items-center justify-center overflow-hidden border", TAMANOS[tamano], className);

  if (vista.tipo === "foto") {
    return (
      <span aria-hidden className={cn(base, "border-border bg-secondary")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la foto sale de un almacén propio; sin optimizador */}
        <img
          src={vista.url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setRota(vista.url)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }
  if (vista.tipo === "icono") {
    const Icono = iconoDeCategoria(vista.clave);
    if (Icono) {
      return (
        <span aria-hidden className={cn(base, CLASES_PALETA[vista.paleta])}>
          <Icono className={TAMANO_ICONO[tamano]} strokeWidth={1.75} />
        </span>
      );
    }
  }
  // Monograma (o una clave de ícono que ya no resuelve: nunca rompe).
  return (
    <span aria-hidden className={cn(base, "font-bold tracking-tight", CLASES_PALETA[vista.paleta])}>
      {vista.tipo === "monograma" ? vista.iniciales : inicialesDe(nombre)}
    </span>
  );
}
