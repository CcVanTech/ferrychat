"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChipFiltro, GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { Input } from "@/components/ui/input";
import { coincideContacto } from "@/lib/campanas/marcas";
import { alternarAudiencia, origenDe, textoOrigen } from "@/lib/campanas/seleccion";
import type { Audiencia, Campana, Contacto, Resultado } from "@/lib/campanas/tipos";
import { EstadoDestinatario } from "./estado-destinatario";
import { FranjaSeleccion } from "./franja-seleccion";
import { MenuPuntos, OpcionMarcable, OpcionMenu } from "./menu-puntos";
import { TarjetaContacto } from "./tarjeta-contacto";
import { useSeleccion } from "./use-seleccion";

export type FiltroPersonas = "dentro" | "reciben" | "no_reciben" | "fuera";

export function PasoAQuien({
  campana, audiencias, contactos, dentro, resultados, filtro, onFiltro, busqueda, onBusqueda,
  onCambiar, onMover, onAudienciaDe, onVer,
}: {
  campana: Campana;
  audiencias: Audiencia[];
  contactos: Contacto[];
  /** Ids de quienes están en la campaña. */
  dentro: ReadonlySet<string>;
  resultados: ReadonlyMap<string, Resultado>;
  filtro: FiltroPersonas;
  onFiltro: (f: FiltroPersonas) => void;
  busqueda: string;
  onBusqueda: (q: string) => void;
  onCambiar: (campana: Campana) => void;
  /** Agrega o quita personas de la campaña (se puede deshacer). */
  onMover: (ids: string[], agregar: boolean) => void;
  onAudienciaDe: (audiencia: Audiencia, contacto: Contacto) => void;
  onVer: (id: string, irALaVistaPrevia: boolean) => void;
}) {
  const { marcados, setMarcados, alternar, salir, alEscape, zona, ancla } = useSeleccion<HTMLDivElement>();
  /** La persona con su menú abierto no desaparece aunque deje de cumplir el filtro. */
  const [fijada, setFijada] = useState<string | null>(null);

  /** Al cerrar, la persona puede salir del filtro: el foco no se queda en el `<body>`. */
  function alAbrirMenu(id: string | null) {
    setFijada(id);
    if (id) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement === document.body) ancla.current?.focus({ preventScroll: true });
    }));
  }

  const grupos: Record<FiltroPersonas, Contacto[]> = {
    dentro: contactos.filter((c) => dentro.has(c.id)),
    reciben: contactos.filter((c) => dentro.has(c.id) && resultados.get(c.id)!.estado !== "excluido"),
    no_reciben: contactos.filter((c) => dentro.has(c.id) && resultados.get(c.id)!.estado === "excluido"),
    fuera: contactos.filter((c) => !dentro.has(c.id)),
  };
  const enGrupo = new Set(grupos[filtro].map((c) => c.id));
  const visibles = contactos.filter((c) => c.id === fijada || (enGrupo.has(c.id) && coincideContacto(c, busqueda)));
  const marcadosDentro = marcados.filter((id) => dentro.has(id));
  const marcadosFuera = marcados.filter((id) => !dentro.has(id));
  const mover = (ids: string[], agregar: boolean) => { salir(); onMover(ids, agregar); };
  const sufijo = (n: number) => (marcadosDentro.length && marcadosFuera.length ? ` (${n})` : "");

  return (
    <div ref={zona} className="flex flex-col gap-3" onKeyDown={alEscape}>
      <div>
        <h3 className="text-sm font-semibold">1. Agrega grupos completos</h3>
        <p className="text-[13px] text-text-3">Al marcar una audiencia entran todos sus contactos. Si alguien está en dos, le llega una sola vez.</p>
      </div>
      <div role="group" aria-label="Audiencias incluidas" className="flex flex-wrap gap-x-2 gap-y-3">
        {audiencias.map((a) => {
          const marcada = campana.audienciaIds.includes(a.id);
          return (
            <ChipFiltro key={a.id} marcado={marcada} onClick={() => onCambiar(alternarAudiencia(campana, a))}>
              {!marcada && <Plus className="h-3.5 w-3.5" aria-hidden />}
              {a.nombre} · {a.contactoIds.length}
            </ChipFiltro>
          );
        })}
        {audiencias.length === 0 && <p className="text-[13px] text-text-3">No hay audiencias. Créalas en la pestaña Audiencias.</p>}
      </div>
      <div className="mt-2">
        <h3 className="text-sm font-semibold">2. Ajusta persona por persona</h3>
        <p className="text-[13px] text-text-3">Toca a alguien para ver su mensaje, quitarlo o agregarlo.</p>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" aria-hidden />
        <Input type="search" className="h-11 rounded-full pl-10" aria-label="Buscar contacto por nombre, teléfono o ciudad" placeholder="Buscar por nombre, teléfono o ciudad" value={busqueda} onChange={(e) => onBusqueda(e.target.value)} />
      </div>
      <div ref={ancla} tabIndex={-1} aria-label="Filtros y selección" role="group" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <FranjaSeleccion
          marcados={marcados}
          visibles={visibles.map((c) => c.id)}
          hayFiltros={visibles.length < contactos.length}
          onMarcados={setMarcados}
          onCancelar={salir}
          acciones={
            <>
              {marcadosDentro.length > 0 && (
                <Button variant="outline" className="h-11 text-danger-text" onClick={() => mover(marcadosDentro, false)}>
                  Quitar de la campaña{sufijo(marcadosDentro.length)}
                </Button>
              )}
              {marcadosFuera.length > 0 && (
                <Button className="h-11" onClick={() => mover(marcadosFuera, true)}>
                  <Plus className="h-4 w-4" aria-hidden /> Agregar a la campaña{sufijo(marcadosFuera.length)}
                </Button>
              )}
            </>
          }
        >
          <GrupoChipsFiltro<FiltroPersonas>
            etiqueta="Qué contactos ver"
            className="gap-y-3 py-1.5"
            valor={filtro}
            onCambio={(v) => v && onFiltro(v)}
            opciones={([["dentro", "En la campaña"], ["reciben", "La reciben"], ["no_reciben", "No la reciben"], ["fuera", "Fuera de la campaña"]] as const)
              .map(([valor, etiqueta]) => ({ valor, etiqueta: `${etiqueta} · ${grupos[valor].length}` }))}
          />
        </FranjaSeleccion>
      </div>
      <ul aria-label="Contactos" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-2.5">
        {visibles.map((c) => {
          const incluido = dentro.has(c.id);
          return (
            <TarjetaContacto
              key={c.id}
              nombre={c.nombre}
              marcado={marcados.includes(c.id)}
              enSeleccion={marcados.length > 0}
              onAlternar={() => { alternar(c.id); onVer(c.id, false); }}
              menu={
                <MenuPuntos etiqueta={`Opciones de ${c.nombre}`} onAbierto={(v) => alAbrirMenu(v ? c.id : null)}>
                  {(cerrar) => (
                    <>
                      <OpcionMenu onClick={() => { cerrar(); onVer(c.id, true); }}>Ver su mensaje</OpcionMenu>
                      <OpcionMenu peligro={incluido} onClick={() => { cerrar(); onMover([c.id], !incluido); }}>
                        {incluido ? "Quitar de la campaña" : "Agregar a la campaña"}
                      </OpcionMenu>
                      <div role="group" aria-label="Sus audiencias" className="mt-1 border-t pt-1">
                        <p className="px-2.5 py-1 text-xs font-semibold text-text-3" aria-hidden>Sus audiencias</p>
                        {audiencias.map((a) => (
                          <OpcionMarcable key={a.id} marcada={a.contactoIds.includes(c.id)} onClick={() => onAudienciaDe(a, c)}>{a.nombre}</OpcionMarcable>
                        ))}
                      </div>
                    </>
                  )}
                </MenuPuntos>
              }
            >
              <p className="pr-8 text-[13px] text-text-3">{c.ciudad ?? "Sin ciudad"} · {textoOrigen(origenDe(campana, c.id, audiencias))}</p>
              {incluido ? <EstadoDestinatario resultado={resultados.get(c.id)!} contacto={c} /> : <Badge variant="outline">Fuera de la campaña</Badge>}
            </TarjetaContacto>
          );
        })}
      </ul>
      {visibles.length === 0 && (
        <p className="py-6 text-center text-[13px] text-text-3">
          {busqueda ? "Ningún contacto coincide con la búsqueda."
            : filtro === "dentro" ? "Todavía no hay nadie. Marca una audiencia o agrega personas desde «Fuera de la campaña»."
            : "No hay nadie aquí."}
        </p>
      )}
    </div>
  );
}
