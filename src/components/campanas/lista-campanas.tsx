"use client";

import { Megaphone } from "lucide-react";
import { alClicCuerpo } from "@/components/lista/clic-cuerpo";
import { Badge } from "@/components/ui/badge";
import { CLASE_RANURA_ESQUINA } from "@/components/ui/boton-puntos";
import { EmptyState } from "@/components/ui/empty-state";
import { PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { evaluarCampana, resumen } from "@/lib/campanas/motor";
import type { Audiencia, Campana, Contacto, Simulacion } from "@/lib/campanas/tipos";
import { cn } from "@/lib/utils";
import { MenuPuntos, OpcionMenu } from "./menu-puntos";

export function ListaCampanas({ campanas, audiencias, contactos, historial, ahora, onEditar, onVerSimulaciones, onDuplicar, onEliminar }: {
  campanas: Campana[];
  audiencias: Audiencia[];
  contactos: Contacto[];
  historial: Simulacion[];
  ahora: string;
  onEditar: (campana: Campana) => void;
  onVerSimulaciones: (campana: Campana) => void;
  onDuplicar: (campana: Campana) => void;
  onEliminar: (campana: Campana) => void;
}) {
  if (campanas.length === 0) {
    return <EmptyState icon={Megaphone} title="Todavía no hay campañas" description="Crea la primera para ver cómo quedaría cada mensaje." />;
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,330px),1fr))] gap-[var(--hueco)]">
      {campanas.map((campana) => {
        const resultados = evaluarCampana(contactos, { campana, audiencias, plantillas: PLANTILLAS, ahora });
        const c = resumen(resultados);
        const ejemplo = resultados.find((r) => r.texto !== null)?.texto;
        const simulaciones = historial.filter((s) => s.campanaId === campana.id).length;
        const nombre = campana.nombre || "Sin nombre";
        const partes = [
          [c.textoLibre, "tu mensaje", "bg-success"],
          [c.plantilla, "plantilla", "bg-info"],
          [c.excluidos, "no reciben", "bg-border-strong"],
        ] as const;
        return (
          <li key={campana.id} onClick={(e) => alClicCuerpo(e, () => onEditar(campana))}
            className="tarjeta-lista relative flex min-w-0 cursor-pointer flex-col items-start gap-2 rounded-2xl border bg-card p-4">
            <h2 className="w-full pr-10">
              <button type="button" onClick={() => onEditar(campana)} className="-my-2.5 min-h-11 max-w-full break-words text-left font-semibold focus-visible:outline-none">
                {nombre}
              </button>
            </h2>
            <div className={cn(CLASE_RANURA_ESQUINA, "absolute right-1.5 top-1.5")}>
              <MenuPuntos etiqueta={`Opciones de ${nombre}`} ancho={208}>
                {(cerrar) => (
                  <>
                    <OpcionMenu onClick={() => { cerrar(); onEditar(campana); }}>Editar</OpcionMenu>
                    <OpcionMenu onClick={() => { cerrar(); onVerSimulaciones(campana); }}>Ver simulaciones</OpcionMenu>
                    <OpcionMenu onClick={() => { cerrar(); onDuplicar(campana); }}>Duplicar</OpcionMenu>
                    <OpcionMenu peligro onClick={() => { cerrar(); onEliminar(campana); }}>Eliminar</OpcionMenu>
                  </>
                )}
              </MenuPuntos>
            </div>
            <Badge variant="outline">{simulaciones ? `Simulada ${simulaciones} ${simulaciones === 1 ? "vez" : "veces"}` : "Borrador"}</Badge>
            <p className="line-clamp-3 whitespace-pre-line break-words text-[13px] text-text-2">
              {ejemplo ?? (c.total ? "Nadie la recibiría todavía." : "Todavía sin destinatarios.")}
            </p>
            <div className="mt-auto w-full pt-1">
              <p className="text-[13px] text-text-3">
                <strong className="text-lg tracking-tight text-foreground">{c.textoLibre + c.plantilla}</strong> de {c.total} la recibirían
              </p>
              <div aria-hidden className="mt-1.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted">
                {partes.map(([n, titulo, color]) => n > 0 && <span key={titulo} className={color} style={{ flex: n }} />)}
              </div>
              <ul className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-text-2">
                {partes.map(([n, titulo, color]) => (
                  <li key={titulo} className="flex items-center gap-1.5">
                    <span aria-hidden className={cn("h-2 w-2 rounded-full", color)} />
                    {n} {titulo}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
