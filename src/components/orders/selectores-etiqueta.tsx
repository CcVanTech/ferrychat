"use client";

import { GrupoOpciones } from "@/components/ui/grupo-opciones";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_DE_FORMATO, ETIQUETAS_POR_HOJA, type EtiquetasPorHoja, type FormatoDeEtiqueta,
} from "@/lib/etiquetas";

/** 092 — Selectores del formato (A4 / térmica) y de las etiquetas por hoja, compartidos por Ajustes y la vista de impresión. */

const CLASE_BASE = "inline-flex min-h-11 items-center justify-center rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const clase = (marcado: boolean) => cn(CLASE_BASE, marcado ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background text-text-2 hover:bg-accent");

export function SelectorDeFormato({ valor, onCambio, deshabilitado }: {
  valor: FormatoDeEtiqueta; onCambio: (f: FormatoDeEtiqueta) => void; deshabilitado?: boolean;
}) {
  return (
    <GrupoOpciones opciones={["a4", "termica"] as const} valor={valor} onCambio={onCambio} etiqueta="Formato de impresión"
      deshabilitado={deshabilitado} className="flex flex-wrap items-center gap-1.5"
      renderOpcion={(o, props, marcado) => <button {...props} className={clase(marcado)}>{ETIQUETA_DE_FORMATO[o]}</button>} />
  );
}

export function SelectorDeDensidad({ valor, onCambio, deshabilitado }: {
  valor: EtiquetasPorHoja; onCambio: (n: EtiquetasPorHoja) => void; deshabilitado?: boolean;
}) {
  return (
    <GrupoOpciones opciones={ETIQUETAS_POR_HOJA.map(String) as `${EtiquetasPorHoja}`[]} valor={String(valor) as `${EtiquetasPorHoja}`}
      onCambio={(v) => onCambio(Number(v) as EtiquetasPorHoja)} etiqueta="Etiquetas por hoja"
      deshabilitado={deshabilitado} className="flex flex-wrap items-center gap-1.5"
      renderOpcion={(o, props, marcado) => <button {...props} className={cn(clase(marcado), "min-w-11")}>{o}</button>} />
  );
}
