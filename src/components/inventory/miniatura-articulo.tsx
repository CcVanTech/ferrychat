"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { CLASES_PALETA, inicialesDe } from "@/lib/monograma";
import { iconoDeCategoria } from "@/lib/inventario-iconos";
import { clasesFondoFoto, fondoLibre, type AparienciaArticulo } from "@/lib/inventario-apariencia";
import { estiloDeFondoLibre } from "@/lib/color-fondo";
import { vistaPrevia } from "@/lib/vista-previa-articulo";

/**
 * Vista previa de un artículo. Cadena de respaldo (081): foto → ícono del
 * artículo → ícono de su categoría → monograma (iniciales). Ícono y monograma
 * van sobre un mosaico cuyo color es el fondo elegido (paleta de tokens) o, en
 * «automático», uno estable derivado del nombre. La foto se ajusta con
 * `cover` o `contain` sobre ese fondo. Si la foto falla al cargar, cae un paso.
 *
 * Es decorativa: el nombre del artículo siempre va al lado, así que no
 * aporta nada a un lector de pantalla.
 */

export type TamanoMiniatura = "xs" | "sm" | "lg" | "xl";

const TAMANOS: Record<TamanoMiniatura, string> = {
  xs: "h-10 w-10 shrink-0 rounded-md text-[13px]",
  sm: "h-14 w-14 shrink-0 rounded-lg text-lg",
  lg: "aspect-[4/3] w-full border-0 border-b text-4xl",
  /**
   * Vista previa de «Editar»: la MISMA proporción 4:3 que la tarjeta (`lg`), a ancho fijo
   * compacto (160 × 120 px), para que «Llenar» vs «Mostrar completa» y el fondo se vean
   * como se verán en la tarjeta (franjas laterales con una foto cuadrada).
   */
  xl: "aspect-[4/3] w-40 max-w-full shrink-0 rounded-xl text-4xl",
};

/** Ícono legible en los tres tamaños (40, 56 px y mosaico 4:3). */
const TAMANO_ICONO: Record<TamanoMiniatura, string> = {
  xs: "h-5 w-5",
  sm: "h-7 w-7",
  lg: "h-14 w-14",
  xl: "h-12 w-12",
};

export function MiniaturaArticulo({
  nombre,
  imagenUrl,
  icono,
  apariencia,
  tamano,
  className,
}: {
  nombre: string;
  imagenUrl?: string | null;
  /** Clave del ícono de la categoría del artículo (o `null`). */
  icono?: string | null;
  /** Ícono propio, ajuste y fondo del artículo (puede pasarse el artículo entero). */
  apariencia?: AparienciaArticulo | null;
  tamano: TamanoMiniatura;
  className?: string;
}) {
  // La foto que ya falló no se vuelve a pedir: se resuelve la cadena sin ella.
  const [rota, setRota] = useState<string | null>(null);
  const vista = vistaPrevia({
    imagenUrl: imagenUrl && rota !== imagenUrl ? imagenUrl : null,
    iconoArticulo: apariencia?.icon,
    icono,
    nombre,
    ajuste: apariencia?.imageFit,
    fondo: apariencia?.imageBg,
  });
  const base = cn("relative flex select-none items-center justify-center overflow-hidden border", TAMANOS[tamano], className);

  if (vista.tipo === "foto") {
    return (
      <span
        aria-hidden
        className={cn(base, clasesFondoFoto(vista.fondo))}
        style={fondoLibre(vista.fondo) ? { backgroundColor: fondoLibre(vista.fondo)! } : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- la foto sale de un almacén propio; sin optimizador */}
        <img
          src={vista.url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setRota(vista.url)}
          className={cn("block h-full w-full", vista.ajuste === "contain" ? "object-contain" : "object-cover")}
        />
      </span>
    );
  }
  if (vista.tipo === "icono") {
    const Icono = iconoDeCategoria(vista.clave);
    if (Icono) {
      return (
        <span aria-hidden className={cn(base, vista.libre ? "border-border" : CLASES_PALETA[vista.paleta])}
          style={vista.libre ? estiloDeFondoLibre(vista.libre) : undefined}>
          <Icono className={TAMANO_ICONO[tamano]} strokeWidth={1.75} />
        </span>
      );
    }
  }
  // Monograma (o una clave de ícono que ya no resuelve: nunca rompe).
  return (
    <span aria-hidden className={cn(base, "font-bold tracking-tight", vista.libre ? "border-border" : CLASES_PALETA[vista.paleta])}
      style={vista.libre ? estiloDeFondoLibre(vista.libre) : undefined}>
      {vista.tipo === "monograma" ? vista.iniciales : inicialesDe(nombre)}
    </span>
  );
}
