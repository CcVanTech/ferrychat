"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { alternarValor } from "@/components/ui/chip-filtro";
import { coincideContacto, desmarcarVisibles, marcarVisibles } from "@/lib/campanas/marcas";
import type { Audiencia, Contacto } from "@/lib/campanas/tipos";
import { formatearDia } from "@/lib/fechas";
import { BarraMarcas } from "./barra-marcas";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { TarjetaContacto } from "./tarjeta-contacto";

/** Audiencias manuales: un contacto puede estar en varias (C14). */
export function Audiencias({ audiencias, contactos, onGuardar }: {
  audiencias: Audiencia[];
  contactos: Contacto[];
  onGuardar: (audiencia: Audiencia) => void;
}) {
  const [borrador, setBorrador] = useState<Audiencia | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const zonaSeleccion = useRef<HTMLFormElement>(null);
  const barra = useRef<HTMLDivElement>(null);

  function salirDeSeleccion() {
    setMarcados([]);
    barra.current?.focus();
  }
  useEscapeSinFoco(borrador !== null && marcados.length > 0, salirDeSeleccion, zonaSeleccion);
  /** Escape dentro de la zona: respeta campos, menús y diálogos; la casilla y el cuerpo sí salen. */
  function alEscapeEnZona(ev: ReactKeyboardEvent<HTMLElement>) {
    if (borrador === null || marcados.length === 0 || ev.key !== "Escape" || ev.defaultPrevented) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    const origen = ev.target instanceof Element ? ev.target : null;
    if (origen?.closest('input:not([type="checkbox"]), select, textarea, [role="menu"]')) return;
    ev.preventDefault();
    ev.stopPropagation();
    salirDeSeleccion();
  }

  function abrir(audiencia: Audiencia) {
    setBorrador(audiencia);
    setBusqueda("");
    setMarcados([]);
  }

  if (!borrador) {
    return (
      <section aria-label="Audiencias" className="flex flex-col gap-3">
        <div className="flex justify-end">
          <Button className="h-11" onClick={() => abrir({ id: `aud_${crypto.randomUUID()}`, nombre: "", descripcion: "", contactoIds: [] })}>
            <Plus className="h-4 w-4" aria-hidden /> Nueva audiencia
          </Button>
        </div>
        <ul className="grid gap-[var(--hueco)] sm:grid-cols-2 lg:grid-cols-3">
          {audiencias.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 rounded-xl border border-border-strong p-4">
              <h2 className="break-words font-semibold">{a.nombre}</h2>
              <p className="text-[13px] text-text-2">{a.descripcion || "Sin descripción"}</p>
              <p className="text-[13px] text-text-3">Contactos ficticios: {a.contactoIds.length}</p>
              <Button variant="outline" className="h-11 self-start" onClick={() => abrir(a)}>
                Editar<span className="sr-only"> {a.nombre}</span>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const visibles = contactos.filter((c) => coincideContacto(c, busqueda));
  const cambiarMiembros = (aplicar: typeof marcarVisibles, ids: readonly string[]) =>
    setBorrador((b) => b && { ...b, contactoIds: aplicar(b.contactoIds, ids) });
  // Los segmentos de cada tarjeta reflejan ya lo marcado en el borrador.
  const conBorrador = [...audiencias.filter((a) => a.id !== borrador.id), { ...borrador, nombre: borrador.nombre || "Nueva audiencia" }];
  const nombreRepetido = audiencias.some((a) => a.id !== borrador.id && a.nombre.toLocaleLowerCase("es") === borrador.nombre.trim().toLocaleLowerCase("es"));

  return (
    <form
      ref={zonaSeleccion}
      className="flex flex-col gap-3"
      onKeyDown={alEscapeEnZona}
      onSubmit={(e) => {
        e.preventDefault();
        if (!borrador.nombre.trim() || nombreRepetido) return;
        onGuardar({ ...borrador, nombre: borrador.nombre.trim() });
        setBorrador(null);
      }}
    >
      <h2 className="text-lg font-bold">Audiencia</h2>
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
      <Input type="search" className="h-11" aria-label="Buscar contacto para la audiencia por nombre, teléfono o ciudad" placeholder="Nombre, teléfono o ciudad" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      <p className="text-[13px] font-semibold" role="status">Contactos en esta audiencia: {borrador.contactoIds.length}</p>
      <BarraMarcas barra={barra} marcados={marcados} visibles={visibles.map((c) => c.id)} onMarcados={setMarcados} onCancelar={salirDeSeleccion}>
        <Button type="button" className="h-11" disabled={!marcados.length} onClick={() => { cambiarMiembros(marcarVisibles, marcados); salirDeSeleccion(); }}>Añadir a la audiencia</Button>
        <Button type="button" variant="outline" className="h-11" disabled={!marcados.length} onClick={() => { cambiarMiembros(desmarcarVisibles, marcados); salirDeSeleccion(); }}>Quitar de la audiencia</Button>
      </BarraMarcas>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visibles.map((c) => {
          const miembro = borrador.contactoIds.includes(c.id);
          return (
            <TarjetaContacto
              key={c.id}
              contacto={c}
              audiencias={conBorrador}
              marcado={marcados.includes(c.id)}
              enSeleccion={marcados.length > 0}
              onAlternar={() => setMarcados((m) => alternarValor(m, c.id))}
              acciones={[
                miembro
                  ? { etiqueta: "Quitar de esta audiencia", alElegir: () => cambiarMiembros(desmarcarVisibles, [c.id]) }
                  : { etiqueta: "Añadir a esta audiencia", alElegir: () => cambiarMiembros(marcarVisibles, [c.id]) },
              ]}
            >
              <div className="mt-1.5"><Badge variant={miembro ? "default" : "outline"}>{miembro ? "En esta audiencia" : "Fuera de esta audiencia"}</Badge></div>
              <p className="mt-1.5 text-xs text-text-3">{c.baja ? "Pidió la baja" : c.consentimiento ? `Consentimiento: ${formatearDia(c.consentimiento.fecha)}` : "Sin consentimiento"}</p>
            </TarjetaContacto>
          );
        })}
      </ul>
      {marcados.length > 0 && <p className="text-right text-[13px] text-warning-text">Hay {marcados.length} marcados sin aplicar: guardar no los añade ni los quita.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" className="h-11" onClick={() => setBorrador(null)}>Cancelar</Button>
        <Button type="submit" className="h-11" disabled={!borrador.nombre.trim() || nombreRepetido}>Guardar audiencia</Button>
      </div>
    </form>
  );
}
