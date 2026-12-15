"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ChevronDown, ChevronUp, FolderOpen, GripVertical, MoreHorizontal, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { ITEM_MENU, MenuFlotante, SeparadorMenu } from "@/components/inventory/menu-flotante";
import { MosaicoCategoria } from "@/components/inventory/selector-icono";
import { DialogoCategoria, DialogoEliminarCategoria } from "@/components/inventory/dialogos-categoria";
import { actualizarCategoria, ordenarCategorias } from "@/components/inventory/acciones-categoria";
import {
  mensajeErrorCategoria, mismoOrden, moverCategoria, ordenarCategoriasPor, reordenarPorArrastre,
  textoPosicion, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";

/**
 * 081 — Pestaña «Categorías» de Inventario: lista con ícono, nombre, conteo y
 * estado; fila fija «Sin categoría». Solo un administrador la edita: ordena
 * (arrastrando o con «Subir/Bajar»), crea, renombra, cambia el ícono, desactiva
 * y elimina. Cualquier otro miembro ve la lista sin controles de gestión.
 */

export type EstadoCategorias = "cargando" | "ok" | "error";

const ICONO_ACCION = "h-4 w-4 shrink-0 text-text-3";
const BOTON_ICONO =
  "grid h-9 w-9 place-items-center rounded-md text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:pointer-events-none disabled:opacity-40";

function textoArticulos(n: number): string {
  return n === 1 ? "1 artículo" : `${n} artículos`;
}

function MenuCategoria({
  categoria, onEditar, onAlternar, onEliminar,
}: { categoria: CategoriaDto; onEditar: () => void; onAlternar: () => void; onEliminar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const elegir = (accion: () => void) => () => { setAbierto(false); accion(); };
  return (
    <>
      <button ref={boton} type="button" aria-label={`Opciones de ${categoria.name}`} aria-haspopup="menu" aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)} className={cn(BOTON_ICONO, abierto && "bg-secondary text-foreground")}>
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <MenuFlotante ancla={boton.current} etiqueta={`Opciones de ${categoria.name}`} ancho={220} onCerrar={() => setAbierto(false)}>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")} onClick={elegir(onEditar)}>
            <Pencil className={ICONO_ACCION} strokeWidth={1.8} aria-hidden />Renombrar o cambiar ícono
          </button>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")} onClick={elegir(onAlternar)}>
            {categoria.active
              ? <PowerOff className={ICONO_ACCION} strokeWidth={1.8} aria-hidden />
              : <Power className={ICONO_ACCION} strokeWidth={1.8} aria-hidden />}
            {categoria.active ? "Desactivar" : "Reactivar"}
          </button>
          <SeparadorMenu />
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5 text-danger-text")} onClick={elegir(onEliminar)}>
            <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />Eliminar…
          </button>
        </MenuFlotante>
      )}
    </>
  );
}

type AccionesFila = {
  indice: number;
  total: number;
  ocupado: boolean;
  onMover: (delta: -1 | 1) => void;
  onEditar: () => void;
  onAlternar: () => void;
  onEliminar: () => void;
};

/** Contenido de una fila. `asa` (el agarre de arrastre) y `acciones` solo existen para un administrador. */
function ContenidoFila({
  categoria, asa, acciones,
}: { categoria: CategoriaDto; asa?: React.ReactNode; acciones?: AccionesFila }) {
  return (
    <>
      {asa}
      <MosaicoCategoria icono={categoria.icon} nombre={categoria.name} className="h-10 w-10" tamanoIcono="h-5 w-5" />
      <span className={cn("flex min-w-0 flex-1 flex-col", !categoria.active && "opacity-70")}>
        <strong className="truncate text-sm font-semibold text-foreground">{categoria.name}</strong>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-3">
          <span className="tabular-nums">{textoArticulos(categoria.itemCount)}</span>
          {!categoria.active && <StatusChip tono="neutral">Inactiva</StatusChip>}
        </span>
      </span>
      {acciones && (
        <span className="flex shrink-0 items-center">
          <button type="button" aria-label={`Subir ${categoria.name}`} disabled={acciones.ocupado || acciones.indice === 0}
            onClick={() => acciones.onMover(-1)} className={BOTON_ICONO}>
            <ChevronUp className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" aria-label={`Bajar ${categoria.name}`} disabled={acciones.ocupado || acciones.indice === acciones.total - 1}
            onClick={() => acciones.onMover(1)} className={BOTON_ICONO}>
            <ChevronDown className="h-4 w-4" aria-hidden />
          </button>
          <MenuCategoria categoria={categoria} onEditar={acciones.onEditar} onAlternar={acciones.onAlternar} onEliminar={acciones.onEliminar} />
        </span>
      )}
    </>
  );
}

const FILA = "flex items-center gap-2 rounded-lg border bg-card px-2 py-2 sm:gap-3 sm:px-3";

function FilaOrdenable({ categoria, acciones }: { categoria: CategoriaDto; acciones: AccionesFila }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: categoria.id });
  const estilo = {
    transform: transform ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)` : undefined,
    transition,
  };
  return (
    <li ref={setNodeRef} style={estilo} className={cn(FILA, isDragging && "relative z-10 shadow-pop")}>
      <ContenidoFila categoria={categoria} acciones={acciones} asa={(
        <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners}
          aria-label={`Arrastrar ${categoria.name} para reordenar`} disabled={acciones.ocupado}
          className={cn(BOTON_ICONO, "w-8 cursor-grab touch-none active:cursor-grabbing")}>
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
      )} />
    </li>
  );
}

export function Categorias({
  categorias, sinCategoria, estado, puedeAdministrar, onRecargar, onMensaje,
}: {
  categorias: readonly CategoriaDto[];
  /** Artículos sin categoría. */
  sinCategoria: number;
  estado: EstadoCategorias;
  puedeAdministrar: boolean;
  /** Vuelve a pedir las categorías (y los artículos) al servidor. */
  onRecargar: () => void;
  onMensaje: (mensaje: string) => void;
}) {
  const [orden, setOrden] = useState<string[]>(() => categorias.map((c) => c.id));
  const [guardando, setGuardando] = useState(false);
  const [anuncio, setAnuncio] = useState("");
  const [error, setError] = useState("");
  const [dialogo, setDialogo] = useState<{ tipo: "crear" } | { tipo: "editar" | "eliminar"; id: string } | null>(null);
  const dndId = useId();

  // El servidor manda: cuando llegan categorías nuevas, el orden local las sigue.
  useEffect(() => { setOrden(categorias.map((c) => c.id)); }, [categorias]);

  const visibles = useMemo(() => ordenarCategoriasPor(categorias, orden), [categorias, orden]);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function aplicarOrden(siguiente: string[], movida: string) {
    if (mismoOrden(siguiente, orden) || guardando) return;
    const previo = orden;
    setOrden(siguiente);
    setGuardando(true);
    setError("");
    const r = await ordenarCategorias(siguiente);
    setGuardando(false);
    const nombre = categorias.find((c) => c.id === movida)?.name ?? "Categoría";
    if (r.ok) {
      setAnuncio(`${textoPosicion(nombre, siguiente.indexOf(movida), siguiente.length)}.`);
      onRecargar();
      return;
    }
    setOrden(previo); // reversión de la actualización optimista
    setError(mensajeErrorCategoria(r.status, r.code));
    if (r.code === "orden_incompleto" || r.code === "not_found") onRecargar();
  }

  function alSoltar(e: DragEndEvent) {
    const activo = String(e.active.id);
    void aplicarOrden(reordenarPorArrastre(orden, activo, e.over ? String(e.over.id) : null), activo);
  }

  async function alternarActiva(c: CategoriaDto) {
    setError("");
    const r = await actualizarCategoria(c.id, { active: !c.active });
    if (r.ok) { onMensaje(c.active ? "Categoría desactivada." : "Categoría reactivada."); onRecargar(); return; }
    setError(mensajeErrorCategoria(r.status, r.code));
    if (r.code === "not_found") onRecargar();
  }

  const nombreDe = (id: unknown) => categorias.find((c) => c.id === String(id))?.name ?? "categoría";
  const anuncios = {
    onDragStart: ({ active }: { active: { id: string | number } }) => `Levantaste ${nombreDe(active.id)}. Usa las flechas para moverla.`,
    onDragOver: ({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) =>
      over ? `${nombreDe(active.id)} está sobre ${nombreDe(over.id)}.` : `${nombreDe(active.id)} está fuera de la lista.`,
    onDragEnd: ({ active }: { active: { id: string | number } }) => `${nombreDe(active.id)} se soltó.`,
    onDragCancel: ({ active }: { active: { id: string | number } }) => `Se canceló el movimiento de ${nombreDe(active.id)}.`,
  };

  const editando = dialogo && dialogo.tipo !== "crear" ? categorias.find((c) => c.id === dialogo.id) : undefined;
  const total = visibles.length;
  const botonNueva = puedeAdministrar && (
    <Button size="sm" onClick={() => setDialogo({ tipo: "crear" })}>
      <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Nueva categoría
    </Button>
  );

  let cuerpo: React.ReactNode;
  if (estado === "cargando") {
    cuerpo = (
      <div role="status" aria-label="Cargando categorías…" className="space-y-2">
        {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg border bg-secondary" />)}
      </div>
    );
  } else if (estado === "error") {
    cuerpo = (
      <EmptyState icon={FolderOpen} title="No se pudieron cargar las categorías"
        description="El resto del inventario sigue funcionando. Intenta de nuevo."
        action={<Button size="sm" variant="outline" onClick={onRecargar}>Reintentar</Button>} />
    );
  } else if (total === 0) {
    cuerpo = (
      <EmptyState icon={FolderOpen} title="Aún no hay categorías"
        description={puedeAdministrar
          ? "Crea la primera para agrupar tu catálogo y filtrarlo más rápido."
          : "Un administrador puede crearlas para agrupar el catálogo."}
        action={botonNueva || undefined} />
    );
  } else {
    const acciones = (c: CategoriaDto, indice: number): AccionesFila => ({
      indice, total, ocupado: guardando,
      onMover: (delta) => void aplicarOrden(moverCategoria(orden, c.id, delta), c.id),
      onEditar: () => setDialogo({ tipo: "editar", id: c.id }),
      onAlternar: () => void alternarActiva(c),
      onEliminar: () => setDialogo({ tipo: "eliminar", id: c.id }),
    });
    cuerpo = puedeAdministrar ? (
      <DndContext id={dndId} sensors={sensores} collisionDetection={closestCenter} onDragEnd={alSoltar}
        accessibility={{
          announcements: anuncios,
          screenReaderInstructions: { draggable: "Para reordenar, presiona espacio, mueve con las flechas y vuelve a presionar espacio para soltar. También puedes usar Subir y Bajar." },
        }}>
        <SortableContext items={orden} strategy={verticalListSortingStrategy}>
          <ul aria-label="Categorías" className="space-y-2">
            {visibles.map((c, i) => <FilaOrdenable key={c.id} categoria={c} acciones={acciones(c, i)} />)}
          </ul>
        </SortableContext>
      </DndContext>
    ) : (
      <ul aria-label="Categorías" className="space-y-2">
        {visibles.map((c) => <li key={c.id} className={FILA}><ContenidoFila categoria={c} /></li>)}
      </ul>
    );
  }

  return (
    <section aria-label="Categorías de inventario" className="mx-auto w-full max-w-3xl min-h-0 flex-1 overflow-y-auto">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite" className="text-[13px] font-semibold tabular-nums text-text-2">
          {estado === "ok" ? (total === 1 ? "1 categoría" : `${total} categorías`) : "Categorías"}
        </p>
        {estado === "ok" && total > 0 && botonNueva}
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-danger-text">{error}</p>}
      {cuerpo}
      {estado === "ok" && (
        <ul aria-label="Artículos sin categoría" className="mt-2">
          <li className={cn(FILA, "border-dashed")}>
            <MosaicoCategoria icono={null} nombre="Sin categoría" className="h-10 w-10" />
            <span className="flex min-w-0 flex-1 flex-col">
              <strong className="truncate text-sm font-semibold text-foreground">Sin categoría</strong>
              <span className="text-xs tabular-nums text-text-3">{textoArticulos(sinCategoria)}</span>
            </span>
          </li>
        </ul>
      )}
      <p role="status" aria-live="polite" className="sr-only">{anuncio}</p>
      {puedeAdministrar && dialogo?.tipo === "crear" && (
        <DialogoCategoria onCerrar={() => setDialogo(null)}
          onGuardada={(m) => { setDialogo(null); onMensaje(m); onRecargar(); }} />
      )}
      {puedeAdministrar && dialogo?.tipo === "editar" && editando && (
        <DialogoCategoria categoria={editando} onCerrar={() => setDialogo(null)}
          onGuardada={(m) => { setDialogo(null); onMensaje(m); onRecargar(); }} />
      )}
      {puedeAdministrar && dialogo?.tipo === "eliminar" && editando && (
        <DialogoEliminarCategoria categoria={editando} categorias={categorias} onCerrar={() => setDialogo(null)}
          onActualizar={onRecargar}
          onEliminada={(m) => { setDialogo(null); onMensaje(m); onRecargar(); }} />
      )}
    </section>
  );
}
