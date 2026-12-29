"use client";

import { createContext, useContext } from "react";
import { ZONA_POR_DEFECTO } from "@/lib/fechas";

/**
 * 097 — Zona horaria del negocio para el cliente (Ajustes → Agenda). El
 * layout la resuelve en el servidor y la baja; así el año que se omite al
 * mostrar fechas es el del negocio y no el del navegador de quien mira.
 */
const ZonaNegocioContext = createContext<string>(ZONA_POR_DEFECTO);

export function ZonaNegocioProvider({
  zona,
  children,
}: {
  zona: string;
  children: React.ReactNode;
}) {
  return <ZonaNegocioContext.Provider value={zona}>{children}</ZonaNegocioContext.Provider>;
}

export function useZonaNegocio(): string {
  return useContext(ZonaNegocioContext);
}
