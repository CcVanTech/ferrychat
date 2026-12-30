"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { GripVertical, Trash2 } from "lucide-react";
import { cacheEtapas } from "@/lib/cache-datos";
import type { StageDto } from "@/lib/types";
import { tonoDeEtapa, type TonoEtapa } from "@/lib/pipeline-colores";
import {
  cambiosDePosicion,
  mismoOrden,
  ordenarEtapas,
  ordenarEtapasPor,
  reordenarPorArrastre,
} from "@/lib/etapas-orden";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  PUNTO_TONO,
  SelectorColorEtapa,
} from "./selector-color-etapa";

/** 141 — estructura común de toda fila: [asa] [color] [nombre] [carril fijo]. */
const FILA_LAYOUT = "flex items-center gap-2 max-sm:gap-1.5";

const ASA =
  "grid h-8 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-md text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing max-sm:h-11 max-sm:w-11";

/**
 * Carril derecho de ancho fijo: papelera en etapas abiertas o píldora
 * ganado/perdido en las ancla. Sin `onEliminar` es la réplica del overlay.
 */
function CarrilEtapa({
  stage,
  onEliminar,
}: {
  stage: StageDto;
  onEliminar?: () => void;
}) {
  return (
    <div className="flex w-20 shrink-0 items-center justify-end">
      {stage.kind !== "open" ? (
        <Badge variant={stage.kind === "won" ? "success" : "secondary"}>
          {stage.kind === "won" ? "ganado" : "perdido"}
        </Badge>
      ) : onEliminar ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Eliminar etapa"
          className="text-text-3 hover:bg-danger-tint hover:text-danger-text"
          onClick={onEliminar}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </Button>
      ) : (
        <span
          aria-hidden
          className="grid h-9 w-9 place-items-center text-text-3"
        >
          <Trash2 className="h-4 w-4" />
        </span>
      )}
    </div>
  );
}

/** Muestra no interactiva del selector de color, para el DragOverlay. */
function PuntoColor({ tono }: { tono: TonoEtapa }) {
  return (
    <span
      aria-hidden
      className={cn(
        "block h-7 w-7 shrink-0 rounded-[8px] border border-[color-mix(in_srgb,var(--bg-raised)_45%,transparent)] max-sm:h-11 max-sm:w-11 max-sm:rounded-[10px]",
        PUNTO_TONO[tono]
      )}
    />
  );
}

/** Gestión de etapas: renombrar, reordenar, agregar, eliminar (con reasignación). */
export function StageManager({
  stages,
  onClose,
  onChanged,
}: {
  stages: StageDto[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<StageDto | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [colorGuardando, setColorGuardando] = useState<string | null>(null);
  const [orden, setOrden] = useState<string[]>(() =>
    ordenarEtapas(stages).map((s) => s.id)
  );
  const [arrastrandoId, setArrastrandoId] = useState<string | null>(null);
  const arrastrandoRef = useRef(false);
  const anchoFila = useRef(0);
  const guardandoOrden = useRef(false);
  const dndId = useId();

  // El servidor manda: si llegan etapas nuevas o con posiciones nuevas, el
  // orden local las sigue (al guardar ya coincide, así que no hay parpadeo).
  useEffect(() => {
    setOrden(ordenarEtapas(stages).map((s) => s.id));
  }, [stages]);

  const visibles = useMemo(
    () => ordenarEtapasPor(stages, orden),
    [stages, orden]
  );
  const ids = visibles.map((s) => s.id);

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Escape cierra el diálogo, salvo que esté abierto el menú de color (lo
  // cierra el propio selector) o haya un arrastre activo: ahí Escape cancela
  // el arrastre con el KeyboardSensor y el diálogo se queda abierto.
  const cerrarRef = useRef(onClose);
  cerrarRef.current = onClose;
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (arrastrandoRef.current || guardandoOrden.current) return;
      const objetivo = e.target as HTMLElement | null;
      if (objetivo?.closest?.('[role="menu"]')) return;
      cerrarRef.current();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, []);

  async function cambiarColor(stage: StageDto, color: TonoEtapa) {
    setError(null);
    setColorGuardando(stage.id);
    try {
      const res = await fetch(`/api/pipeline/stages/${stage.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ color }),
      }).catch(() => null);
      if (!res?.ok) {
        const data = (await res?.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(data?.error?.message ?? "No se pudo guardar el color");
        return;
      }
      cacheEtapas.invalidar();
      onChanged();
    } finally {
      setColorGuardando(null);
    }
  }

  async function rename(stage: StageDto, name: string) {
    if (!name.trim() || name === stage.name) return;
    await fetch(`/api/pipeline/stages/${stage.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    }).catch(() => null);
    cacheEtapas.invalidar();
    onChanged();
  }

  /** Guarda el orden nuevo (optimista) y revierte si algún PATCH falla. */
  async function aplicarOrden(siguiente: string[], previo: string[]) {
    if (mismoOrden(siguiente, previo) || guardandoOrden.current) return;
    const cambios = cambiosDePosicion(siguiente, stages);
    if (cambios.length === 0) return;
    setOrden(siguiente);
    guardandoOrden.current = true;
    setError(null);
    try {
      const respuestas = await Promise.all(
        cambios.map(({ id, position }) =>
          fetch(`/api/pipeline/stages/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ position }),
          }).catch(() => null)
        )
      );
      const fallo = respuestas.find((r) => r && !r.ok);
      if (respuestas.some((r) => !r?.ok)) {
        const data = (await fallo?.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setOrden(previo);
        setError(
          data?.error?.message ?? "No se pudo guardar el orden de las etapas"
        );
        return;
      }
      cacheEtapas.invalidar();
      onChanged();
    } finally {
      guardandoOrden.current = false;
    }
  }

  async function add() {
    if (!newName.trim()) return;
    await fetch("/api/pipeline/stages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: newName.trim() }),
    }).catch(() => null);
    setNewName("");
    cacheEtapas.invalidar();
    onChanged();
  }

  async function remove(stage: StageDto, moveToId: string | null) {
    setError(null);
    const url = moveToId
      ? `/api/pipeline/stages/${stage.id}?moveTo=${moveToId}`
      : `/api/pipeline/stages/${stage.id}`;
    const res = await fetch(url, { method: "DELETE" }).catch(() => null);
    if (!res) return;
    if (res.status === 409) {
      const data = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      if (data?.error?.code === "stage_has_leads") {
        setDeleting(stage);
        return;
      }
      setError(data?.error?.message ?? "No se pudo eliminar");
      return;
    }
    setDeleting(null);
    setMoveTo("");
    cacheEtapas.invalidar();
    onChanged();
  }

  function alEmpezar(e: DragStartEvent) {
    const id = String(e.active.id);
    arrastrandoRef.current = true;
    anchoFila.current = e.active.rect.current.initial?.width ?? 0;
    setArrastrandoId(id);
  }

  function alSoltar(e: DragEndEvent) {
    const activo = String(e.active.id);
    arrastrandoRef.current = false;
    setArrastrandoId(null);
    const siguiente = reordenarPorArrastre(
      ids,
      activo,
      e.over ? String(e.over.id) : null
    );
    void aplicarOrden(siguiente, ids);
  }

  function alCancelar() {
    arrastrandoRef.current = false;
    setArrastrandoId(null);
  }

  const nombreDe = (id: string | number) =>
    stages.find((s) => s.id === String(id))?.name ?? "Etapa";
  const total = visibles.length;
  const anuncios: Announcements = {
    onDragStart: ({ active }) =>
      `Se levantó «${nombreDe(active.id)}». Usa las flechas arriba y abajo para moverla; Espacio o Enter para soltarla y Escape para cancelar.`,
    onDragOver: ({ active, over }) => {
      if (!over) return `«${nombreDe(active.id)}» está fuera de la lista.`;
      const destino = reordenarPorArrastre(
        ids,
        String(active.id),
        String(over.id)
      );
      return `Se movió a la posición ${destino.indexOf(String(active.id)) + 1} de ${total}.`;
    },
    onDragEnd: ({ active, over }) => {
      const id = String(active.id);
      const final = reordenarPorArrastre(ids, id, over ? String(over.id) : null);
      return `Se soltó «${nombreDe(id)}» en la posición ${final.indexOf(id) + 1} de ${total}.`;
    },
    onDragCancel: ({ active }) =>
      `Se canceló el movimiento de «${nombreDe(active.id)}».`,
  };

  const arrastrando = arrastrandoId
    ? stages.find((s) => s.id === arrastrandoId) ?? null
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-lg border bg-popover p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-4 font-semibold">Etapas del pipeline</h3>
        <DndContext
          id={dndId}
          sensors={sensores}
          collisionDetection={closestCenter}
          onDragStart={alEmpezar}
          onDragEnd={alSoltar}
          onDragCancel={alCancelar}
          accessibility={{
            announcements: anuncios,
            screenReaderInstructions: {
              draggable:
                "Para reordenar una etapa, enfoca su asa con el tabulador, presiona Espacio o Enter para levantarla, muévete con las flechas arriba y abajo y vuelve a presionar Espacio o Enter para soltarla. Escape cancela el movimiento.",
            },
          }}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="space-y-2">
              {visibles.map((s) => (
                <FilaOrdenable
                  key={s.id}
                  stage={s}
                  tono={tonoDeEtapa(s, s.position)}
                  colorGuardando={colorGuardando === s.id}
                  onRenombrar={(nombre) => void rename(s, nombre)}
                  onCambiarColor={(color) => void cambiarColor(s, color)}
                  onEliminar={() => void remove(s, null)}
                />
              ))}
            </ul>
          </SortableContext>
          {typeof document !== "undefined" &&
            createPortal(
              <DragOverlay
                dropAnimation={null}
                zIndex={60}
                className="pointer-events-none"
              >
                {arrastrando ? (
                  <div
                    style={{
                      width:
                        anchoFila.current > 0 ? anchoFila.current : undefined,
                    }}
                    className="pointer-events-none scale-[1.01] rounded-md border border-border-strong bg-popover shadow-[0_1px_2px_color-mix(in_srgb,var(--overlay)_60%,transparent),0_10px_24px_-6px_var(--overlay),0_30px_80px_-20px_var(--overlay)] ring-1 ring-border-strong"
                  >
                    <div className={FILA_LAYOUT}>
                      <span aria-hidden className={cn(ASA, "cursor-grabbing")}>
                        <GripVertical className="h-4 w-4" />
                      </span>
                      <PuntoColor
                        tono={tonoDeEtapa(arrastrando, arrastrando.position)}
                      />
                      <div className="flex h-9 min-w-0 flex-1 items-center truncate rounded-md border border-input bg-background px-3 text-sm shadow-sm">
                        <span className="truncate">{arrastrando.name}</span>
                      </div>
                      <CarrilEtapa stage={arrastrando} />
                    </div>
                  </div>
                ) : null}
              </DragOverlay>,
              document.body
            )}
        </DndContext>

        {deleting && (
          <div className="mt-4 rounded-md border border-warning-soft bg-warning-tint p-3">
            <p className="text-sm text-warning-text">
              &quot;{deleting.name}&quot; tiene tarjetas. Elige a dónde moverlas:
            </p>
            <div className="mt-2 flex gap-2">
              <Select
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                className="flex-1"
              >
                <option value="">Etapa destino…</option>
                {visibles
                  .filter((s) => s.id !== deleting.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
              <Button
                variant="destructive"
                size="sm"
                disabled={!moveTo}
                onClick={() => void remove(deleting, moveTo)}
              >
                Mover y eliminar
              </Button>
            </div>
          </div>
        )}

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <div className="mt-4 flex gap-2 border-t pt-4">
          <Input
            placeholder="Nueva etapa…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void add();
            }}
          />
          <Button onClick={() => void add()} disabled={!newName.trim()}>
            Agregar
          </Button>
        </div>

        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  );
}

function FilaOrdenable({
  stage,
  tono,
  colorGuardando,
  onRenombrar,
  onCambiarColor,
  onEliminar,
}: {
  stage: StageDto;
  tono: TonoEtapa;
  colorGuardando: boolean;
  onRenombrar: (nombre: string) => void;
  onCambiarColor: (color: TonoEtapa) => void;
  onEliminar: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stage.id });

  // Mientras se arrastra, la fila origen se queda en su sitio como hueco
  // (placeholder) y no se desplaza; las demás se deslizan solas.
  const estilo: React.CSSProperties = {
    transform: isDragging
      ? undefined
      : transform
        ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
        : undefined,
    transition: isDragging ? undefined : transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={estilo}
      data-fila-etapa={stage.id}
      className={cn(
        "rounded-md border border-transparent",
        isDragging &&
          "border-dashed border-border-strong bg-subtle shadow-[inset_0_2px_6px_var(--overlay)]"
      )}
    >
      <div className={cn(FILA_LAYOUT, isDragging && "opacity-0")}>
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reordenar ${stage.name}`}
          className={ASA}
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
        <SelectorColorEtapa
          tono={tono}
          deshabilitado={colorGuardando}
          onElegir={onCambiarColor}
        />
        <Input
          defaultValue={stage.name}
          aria-label={`Nombre de la etapa ${stage.name}`}
          onBlur={(e) => onRenombrar(e.target.value)}
          className="min-w-0 flex-1"
        />
        <CarrilEtapa stage={stage} onEliminar={onEliminar} />
      </div>
    </li>
  );
}
