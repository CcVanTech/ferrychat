"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import { alClicCuerpo } from "@/components/lista/clic-cuerpo";
import { Badge } from "@/components/ui/badge";
import { CLASE_RANURA_ESQUINA } from "@/components/ui/boton-puntos";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { coincideContacto, desmarcarVisibles, marcarVisibles } from "@/lib/campanas/marcas";
import type { Audiencia, Contacto } from "@/lib/campanas/tipos";
import { formatearDia } from "@/lib/fechas";
import { cn } from "@/lib/utils";
import { FranjaSeleccion } from "./franja-seleccion";
import { MenuPuntos, OpcionMenu } from "./menu-puntos";
import { TarjetaContacto } from "./tarjeta-contacto";
import { useSeleccion } from "./use-seleccion";

/** Audiencias manuales: un contacto puede estar en varias (C14). */
export function Audiencias({ audiencias, contactos, onEditar, onCrearCampana, onDuplicar, onEliminar }: {
  audiencias: Audiencia[];
  contactos: Contacto[];
  onEditar: (audiencia: Audiencia) => void;
  onCrearCampana: (audiencia: Audiencia) => void;
  onDuplicar: (audiencia: Audiencia) => void;
  onEliminar: (audiencia: Audiencia) => void;
}) {
  if (audiencias.length === 0) {
    return <EmptyState icon={Users} title="Todavía no hay audiencias" description="Agrupa clientes para elegirlos de una vez en una campaña." />;
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,330px),1fr))] gap-[var(--hueco)]">
      {audiencias.map((a) => {
        const aceptan = contactos.filter((c) => a.contactoIds.includes(c.id) && c.consentimiento && !c.baja).length;
        return (
          <li key={a.id} onClick={(e) => alClicCuerpo(e, () => onEditar(a))}
            className="tarjeta-lista relative flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-2xl border bg-card p-4">
            <h2 className="pr-10">
              <button type="button" onClick={() => onEditar(a)} className="-my-2.5 min-h-11 max-w-full break-words text-left font-semibold focus-visible:outline-none">
                {a.nombre}
              </button>
            </h2>
            <div className={cn(CLASE_RANURA_ESQUINA, "absolute right-1.5 top-1.5")}>
              <MenuPuntos etiqueta={`Opciones de ${a.nombre}`}>
                {(cerrar) => (
                  <>
                    <OpcionMenu onClick={() => { cerrar(); onCrearCampana(a); }}>Crear campaña con esta audiencia</OpcionMenu>
                    <OpcionMenu onClick={() => { cerrar(); onEditar(a); }}>Editar contactos</OpcionMenu>
                    <OpcionMenu onClick={() => { cerrar(); onDuplicar(a); }}>Duplicar</OpcionMenu>
                    <OpcionMenu peligro onClick={() => { cerrar(); onEliminar(a); }}>Eliminar</OpcionMenu>
                  </>
                )}
              </MenuPuntos>
            </div>
            <p className="break-words text-[13px] text-text-2">{a.descripcion || "Sin descripción"}</p>
            <p className="mt-auto pt-2 text-[13px] text-text-3">
              <strong className="text-lg text-foreground">{a.contactoIds.length}</strong>{" "}
              {a.contactoIds.length === 1 ? "contacto" : "contactos"} · {aceptan} {aceptan === 1 ? "acepta" : "aceptan"} promociones
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function EditorAudiencia({ inicial, audiencias, contactos, onGuardar, onCerrar }: {
  inicial: Audiencia;
  audiencias: Audiencia[];
  contactos: Contacto[];
  onGuardar: (audiencia: Audiencia) => void;
  onCerrar: () => void;
}) {
  const [borrador, setBorrador] = useState(inicial);
  const [busqueda, setBusqueda] = useState("");
  const { marcados, setMarcados, alternar, salir, alEscape, zona, ancla } = useSeleccion<HTMLFormElement>();

  const visibles = contactos.filter((c) => coincideContacto(c, busqueda));
  const cambiarMiembros = (aplicar: typeof marcarVisibles, ids: readonly string[]) =>
    setBorrador((b) => ({ ...b, contactoIds: aplicar(b.contactoIds, ids) }));
  // Las audiencias de cada tarjeta reflejan ya lo marcado en el borrador.
  const conBorrador = [...audiencias.filter((a) => a.id !== borrador.id), { ...borrador, nombre: borrador.nombre || "Nueva audiencia" }];
  const nombreRepetido = audiencias.some((a) => a.id !== borrador.id && a.nombre.toLocaleLowerCase("es") === borrador.nombre.trim().toLocaleLowerCase("es"));

  return (
    <form
      ref={zona}
      aria-label="Audiencia"
      className="flex flex-col gap-3 p-4 sm:p-6"
      onKeyDown={alEscape}
      onSubmit={(e) => {
        e.preventDefault();
        if (!borrador.nombre.trim() || nombreRepetido) return;
        onGuardar({ ...borrador, nombre: borrador.nombre.trim() });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="nombre-audiencia">Nombre</Label>
          <Input id="nombre-audiencia" required maxLength={60} className="mt-1 h-11" value={borrador.nombre} aria-invalid={nombreRepetido} aria-describedby={nombreRepetido ? "nombre-repetido" : undefined} onChange={(e) => setBorrador({ ...borrador, nombre: e.target.value })} />
          {nombreRepetido && <p id="nombre-repetido" role="alert" className="mt-1 text-[13px] text-danger-text">Ya existe una audiencia con ese nombre.</p>}
        </div>
        <div>
          <Label htmlFor="descripcion-audiencia">Descripción (opcional)</Label>
          <Input id="descripcion-audiencia" maxLength={160} className="mt-1 h-11" value={borrador.descripcion} onChange={(e) => setBorrador({ ...borrador, descripcion: e.target.value })} />
        </div>
      </div>
      <Input type="search" className="h-11 rounded-full" aria-label="Buscar contacto para la audiencia por nombre, teléfono o ciudad" placeholder="Buscar por nombre, teléfono o ciudad" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      <div ref={ancla} tabIndex={-1} role="group" aria-label="Selección de contactos" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <FranjaSeleccion
          marcados={marcados}
          visibles={visibles.map((c) => c.id)}
          hayFiltros={busqueda !== ""}
          onMarcados={setMarcados}
          onCancelar={salir}
          acciones={
            <>
              {marcados.some((id) => !borrador.contactoIds.includes(id)) && (
                <Button type="button" className="h-11" onClick={() => { cambiarMiembros(marcarVisibles, marcados); salir(); }}>Añadir a la audiencia</Button>
              )}
              {marcados.some((id) => borrador.contactoIds.includes(id)) && (
                <Button type="button" variant="outline" className="h-11" onClick={() => { cambiarMiembros(desmarcarVisibles, marcados); salir(); }}>Quitar de la audiencia</Button>
              )}
            </>
          }
        >
          <p className="text-[13px] font-semibold" role="status">Contactos en esta audiencia: {borrador.contactoIds.length}</p>
        </FranjaSeleccion>
      </div>
      <ul aria-label="Contactos" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-2.5">
        {visibles.map((c) => {
          const miembro = borrador.contactoIds.includes(c.id);
          const propias = conBorrador.filter((a) => a.contactoIds.includes(c.id));
          return (
            <TarjetaContacto
              key={c.id}
              nombre={c.nombre}
              marcado={marcados.includes(c.id)}
              enSeleccion={marcados.length > 0}
              onAlternar={() => alternar(c.id)}
              menu={
                <MenuPuntos etiqueta={`Opciones de ${c.nombre}`} ancho={220}>
                  {(cerrar) => (
                    <OpcionMenu onClick={() => { cerrar(); cambiarMiembros(miembro ? desmarcarVisibles : marcarVisibles, [c.id]); }}>
                      {miembro ? "Quitar de esta audiencia" : "Añadir a esta audiencia"}
                    </OpcionMenu>
                  )}
                </MenuPuntos>
              }
            >
              <p className="pr-8 text-[13px] text-text-3"><span className="whitespace-nowrap">{c.telefono}</span> · {c.ciudad ?? "Sin ciudad"}</p>
              <p className="text-xs text-text-3">{propias.map((a) => a.nombre).join(", ") || "Sin audiencia"}</p>
              <Badge variant={miembro ? "default" : "outline"}>{miembro ? "En esta audiencia" : "Fuera de esta audiencia"}</Badge>
              <p className="text-xs text-text-3">{c.baja ? "Pidió la baja" : c.consentimiento ? `Aceptó promociones: ${formatearDia(c.consentimiento.fecha)}` : "No aceptó promociones"}</p>
            </TarjetaContacto>
          );
        })}
      </ul>
      {visibles.length === 0 && <p className="py-4 text-center text-[13px] text-text-3">Ningún contacto coincide con la búsqueda.</p>}
      {marcados.length > 0 && <p className="text-right text-[13px] text-warning-text">{marcados.length === 1 ? "Hay 1 marcado sin aplicar: guardar no lo añade ni lo quita." : `Hay ${marcados.length} marcados sin aplicar: guardar no los añade ni los quita.`}</p>}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 sm:-mx-6 sm:-mb-6 sm:px-6">
        <Button type="button" variant="ghost" className="h-11" onClick={onCerrar}>Cancelar</Button>
        <Button type="submit" className="h-11" disabled={!borrador.nombre.trim() || nombreRepetido}>Guardar audiencia</Button>
      </div>
    </form>
  );
}
