"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pestanas } from "@/components/ui/pestanas";
import { IconoFamilia } from "@/components/inventory/icono-familia";
import { SelectorFamilia } from "@/components/inventory/selector-familia";
import { SelectorIconoFamilia } from "@/components/inventory/selector-icono-familia";
import { contarRamas, SIN_FAMILIA, type FamiliaDto, type IndiceFamilias } from "@/lib/familias";
import { normalizarIconoFamilia } from "@/lib/familias-icono";
import { NOMBRE_CATEGORIA_MAX } from "@/lib/inventario-categorias";

type Vista = "organizacion" | "categorias";
type Accion = { tipo: "nueva"; parentId: string | null } | { tipo: "editar" | "eliminar"; familia: FamiliaDto };
const BOTON_ICONO = "grid h-11 w-11 shrink-0 place-items-center rounded-md text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Organizacion({
  vista, onVista, categorias, indice, estado, puedeAdministrar, onRecargar, onFiltrar,
}: {
  vista: Vista; onVista: (vista: Vista) => void; categorias: ReactNode;
  indice: IndiceFamilias<FamiliaDto>; estado: "cargando" | "error" | "ok"; puedeAdministrar: boolean;
  onRecargar: (aviso?: string) => void; onFiltrar: (id: string) => void;
}) {
  return (
    <Pestanas<Vista> activa={vista} onCambio={onVista} etiqueta="Organización del inventario"
      className="min-h-0 overflow-y-auto" pestanas={[
        { id: "organizacion", etiqueta: "Familias", contenido: (
          <Familias indice={indice} estado={estado} puedeAdministrar={puedeAdministrar} onRecargar={onRecargar} onFiltrar={onFiltrar} />
        ) },
        { id: "categorias", etiqueta: "Categorías", contenido: categorias },
      ]} />
  );
}

function Familias({
  indice, estado, puedeAdministrar, onRecargar, onFiltrar,
}: {
  indice: IndiceFamilias<FamiliaDto>; estado: "cargando" | "error" | "ok"; puedeAdministrar: boolean;
  onRecargar: (aviso?: string) => void; onFiltrar: (id: string) => void;
}) {
  const [cerradas, setCerradas] = useState<ReadonlySet<string>>(new Set());
  const [accion, setAccion] = useState<Accion | null>(null);
  const conteos = useMemo(() => contarRamas(indice), [indice]);
  const titulo = useRef<HTMLHeadingElement>(null);
  const tituloId = useId();
  const filas = indice.filas(cerradas);

  function alternar(id: string) {
    setCerradas((actual) => {
      const siguiente = new Set(actual);
      if (!siguiente.delete(id)) siguiente.add(id);
      return siguiente;
    });
  }

  function terminada(aviso: string, destino?: string | null) {
    if (destino != null) {
      const abrir = new Set(indice.ruta(destino).map((f) => f.id));
      setCerradas((actual) => new Set([...actual].filter((id) => !abrir.has(id))));
    }
    setAccion(null);
    onRecargar(aviso);
    if (accion?.tipo === "eliminar") requestAnimationFrame(() => titulo.current?.focus());
  }

  return (
    <section aria-labelledby={tituloId} className="rounded-xl border bg-card p-3 sm:p-5">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="kicker">Mapa del catálogo</p>
          <h2 id={tituloId} ref={titulo} tabIndex={-1} className="mt-1 text-lg font-semibold text-foreground">Familias y subfamilias</h2>
          <p className="mt-1 text-sm text-text-2">Cada artículo puede pertenecer a un nivel de la rama. Los conteos incluyen inactivos.</p>
        </div>
        {puedeAdministrar && estado === "ok" && (
          <Button variant="outline" onClick={() => setAccion({ tipo: "nueva", parentId: null })}>
            <Plus aria-hidden className="mr-1 h-4 w-4" />Nueva familia
          </Button>
        )}
      </header>
      {estado === "cargando" && <p role="status" className="py-3 text-sm text-text-2">Cargando familias…</p>}
      {estado === "error" && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-danger-text">No se pudieron cargar las familias.</p>
          <Button variant="outline" onClick={() => onRecargar()}>Reintentar</Button>
        </div>
      )}
      {estado === "ok" && filas.length === 0 && <p className="rounded-lg border border-dashed p-4 text-sm text-text-2">Todavía no hay familias.</p>}
      <ul aria-label="Ramas de familias" className="space-y-1.5">
        {filas.map(({ familia, nivel }) => {
          const { id, name, itemCount } = familia;
          const subfamilias = indice.hijos(id).length > 0;
          const abierta = !cerradas.has(id);
          const ruta = indice.nombreRuta(id);
          const total = conteos.get(id)?.itemCount ?? itemCount;
          return (
            <li key={id} style={{ marginInlineStart: Math.min(nivel, 3) * 8 }}
              className="flex flex-wrap items-center gap-x-1 rounded-md border border-border bg-background p-1 sm:flex-nowrap sm:gap-x-2">
              {subfamilias && (
                <button type="button" aria-expanded={abierta} aria-label={`${abierta ? "Plegar" : "Expandir"} ${name}`}
                  className={BOTON_ICONO} onClick={() => alternar(id)}>
                  {abierta ? <ChevronDown aria-hidden className="h-4 w-4" /> : <ChevronRight aria-hidden className="h-4 w-4" />}
                </button>
              )}
              <div className="min-w-[8rem] flex-1 py-1">
                <button type="button" onClick={() => onFiltrar(id)} aria-label={`Ver artículos de ${ruta}`}
                  className="flex max-w-full items-start gap-1.5 rounded text-left text-sm font-semibold text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <IconoFamilia icono={familia.icon} className="mt-0.5" />
                  <span className="min-w-0 break-words">{name}</span>
                </button>
                {nivel > 0 && <p className="break-words text-xs text-text-2">{ruta}</p>}
                <p className="mt-0.5 text-xs tabular-nums text-text-2">{itemCount} en esta familia · {total} en la rama</p>
              </div>
              {puedeAdministrar && (
                <div className="ml-auto flex shrink-0">
                  <button type="button" aria-label={`Agregar subfamilia a ${name}`} className={BOTON_ICONO}
                    onClick={() => setAccion({ tipo: "nueva", parentId: id })}><Plus aria-hidden className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Editar ${name}`} className={BOTON_ICONO}
                    onClick={() => setAccion({ tipo: "editar", familia })}><Pencil aria-hidden className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Eliminar ${name}`} className={BOTON_ICONO}
                    onClick={() => setAccion({ tipo: "eliminar", familia })}><Trash2 aria-hidden className="h-4 w-4" /></button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {accion && (
        <DialogoFamilia accion={accion} indice={indice} onCerrar={() => setAccion(null)} onHecho={terminada}
          conteo={accion.tipo === "eliminar" ? conteos.get(accion.familia.id) : undefined} onActualizar={() => onRecargar()} />
      )}
    </section>
  );
}

const SIN_DESTINO = "";
const DESTINO_NULO = "ninguna";
const cantidad = (n: number, singular: string) => `${n} ${singular}${n === 1 ? "" : "s"}`;

function DialogoFamilia({
  accion, indice, conteo, onCerrar, onHecho, onActualizar,
}: {
  accion: Accion; indice: IndiceFamilias; conteo?: { itemCount: number; familyCount: number };
  onCerrar: () => void; onHecho: (aviso: string, destino?: string | null) => void; onActualizar: () => void;
}) {
  const id = useId();
  const editada = accion.tipo === "nueva" ? null : accion.familia;
  const eliminar = accion.tipo === "eliminar";
  const [nombre, setNombre] = useState(editada?.name ?? "");
  const [padre, setPadre] = useState((accion.tipo === "nueva" ? accion.parentId : accion.familia.parentId) ?? "");
  const [icono, setIcono] = useState<string | null>(() => normalizarIconoFamilia(editada?.icon));
  const [destino, setDestino] = useState(SIN_DESTINO);
  const [conteoActual, setConteoActual] = useState(conteo);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const excluir = useMemo(() => editada ? indice.rama(editada.id) : undefined, [editada, indice]);
  const titulo = eliminar ? `Eliminar «${editada?.name}»` : editada ? "Editar familia" : "Nueva familia";
  const listo = eliminar
    ? Boolean(conteoActual && (destino === DESTINO_NULO || (destino && indice.porId.has(destino) && !excluir?.has(destino))))
    : Boolean(nombre.trim());

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado || !listo) return;
    setOcupado(true);
    setError("");
    const respuesta = await fetch(editada ? `/api/inventory/families/${editada.id}` : "/api/inventory/families", {
      method: eliminar ? "DELETE" : editada ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(eliminar
        ? { ...conteoActual, moveTo: destino === DESTINO_NULO ? null : destino }
        : { name: nombre, parentId: padre || null, icon: icono }),
    }).catch(() => null);
    setOcupado(false);
    if (respuesta?.ok) {
      onHecho(eliminar ? "Rama eliminada. No se borró ningún artículo." : editada ? "Familia actualizada." : "Familia creada.", eliminar ? null : padre);
      return;
    }
    const datos = await respuesta?.json().catch(() => null) as { error?: {
      code?: string; message?: string; details?: { itemCount: number; familyCount: number };
    } } | null | undefined;
    if (datos?.error?.code === "conteo_cambio" && datos.error.details) {
      setConteoActual(datos.error.details);
      setDestino(SIN_DESTINO);
      onActualizar();
    }
    setError(datos?.error?.message ?? "No se pudo guardar. Vuelve a intentarlo.");
  }

  return (
    <DialogoModal role={eliminar ? "alertdialog" : "dialog"} etiquetadoPor={`${id}-titulo`}
      onCerrar={() => { if (!ocupado) onCerrar(); }} className="max-w-lg p-4 sm:p-5">
      <form onSubmit={guardar} className="space-y-4" aria-busy={ocupado}>
        <h2 id={`${id}-titulo`} className="break-words text-lg font-semibold text-foreground">{titulo}</h2>
        {editada && <p className="break-words text-sm text-text-2">{indice.nombreRuta(editada.id)}</p>}
        {eliminar ? (
          <>
            <p className="rounded-md border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text">
              La rama contiene <strong>{cantidad(conteoActual?.familyCount ?? 0, "familia")}</strong> y <strong>{cantidad(conteoActual?.itemCount ?? 0, "artículo")}</strong> (incluye inactivos). Los artículos se reasignarán sin cambiar su stock ni su historial.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-destino`}>Destino de los artículos</Label>
              <SelectorFamilia id={`${id}-destino`} indice={indice} value={destino} onCambio={setDestino} excluir={excluir}
                required disabled={ocupado} opciones={[
                  { valor: SIN_DESTINO, etiqueta: "Elige un destino", deshabilitada: true },
                  { valor: DESTINO_NULO, etiqueta: SIN_FAMILIA },
                ]} />
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-nombre`}>Nombre</Label>
              <Input id={`${id}-nombre`} required maxLength={NOMBRE_CATEGORIA_MAX} disabled={ocupado}
                value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-padre`}>Familia superior</Label>
              <SelectorFamilia id={`${id}-padre`} indice={indice} value={padre} onCambio={setPadre} excluir={excluir}
                disabled={ocupado} opciones={[{ valor: "", etiqueta: "Raíz (sin familia superior)" }]} />
            </div>
            <div className="space-y-1.5">
              <p id={`${id}-icono`} className="text-sm font-medium text-foreground">Ícono (opcional)</p>
              <p className="text-xs text-text-3">Elige uno de la lista, un emoji o déjalo sin ícono. Se ve junto al nombre en el árbol y en el selector de familia.</p>
              <SelectorIconoFamilia valor={icono} onCambio={(valor) => { setIcono(valor); setError(""); }}
                nombre={nombre} deshabilitado={ocupado} ariaLabelledBy={`${id}-icono`} />
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCerrar} disabled={ocupado}>Cancelar</Button>
          <Button type="submit" variant={eliminar ? "destructive" : "default"} disabled={ocupado || !listo}>
            {ocupado ? "Guardando…" : eliminar ? "Eliminar rama" : "Guardar familia"}
          </Button>
        </div>
      </form>
    </DialogoModal>
  );
}
