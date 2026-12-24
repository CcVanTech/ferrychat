"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { MessageSquareText, Plus, Settings2, Trophy, XCircle } from "lucide-react";
import type { LossReason, PriorityValue, StageDto } from "@/lib/types";
import { DEFAULT_CURRENCY, formatMoneyCents, isCurrency, sumable } from "@/lib/money";
import {
  FILTROS_VACIOS,
  cumpleFiltros,
  hayFiltros,
  type FiltrosPipeline,
  type OrigenValue,
} from "@/lib/pipeline-filtros";
import { tonoDeEtapa, type TonoEtapa } from "@/lib/pipeline-colores";
import { cn } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { useZonaNegocio } from "@/components/zona-negocio";
import { formatTime } from "@/components/inbox/helpers";
import { useDiferido } from "@/components/ui/skeleton";
import { EsqueletoPipeline } from "@/components/lista/esqueletos";
import { StageManager } from "./stage-manager";
import { LossReasonDialog } from "./loss-reason-dialog";
import { AmountDialog } from "./amount-dialog";
import { PriorityBadge } from "./priority-picker";
import { LeadDrawer } from "./lead-drawer";
import { FiltrosPipeline as BarraFiltrosPipeline } from "./filtros-pipeline";
import { NuevoTratoDialog } from "./nuevo-trato-dialog";
import { Promociones } from "./promociones";

export type BoardLead = {
  id: string;
  stageId: string;
  position: number;
  lastActivityAt: string | null;
  contact: {
    id: string;
    name: string;
    phone: string | null;
    /** 086 — origen del cliente, para el filtro del tablero. */
    origin: OrigenValue | null;
  };
  conversationId: string | null;
  amountCents: number | null;
  currency: string | null;
  priority: PriorityValue | null;
};

type VistaPipeline = "pipeline" | "promociones";

export function PipelineClient({
  pedidos = false,
  puedeAdministrarPromos = false,
  puedeAnalizarCostosPromos = false,
  currencyInicial,
}: {
  /** 094 — con PEDIDOS se ofrece la pestaña Promociones en Pipeline. */
  pedidos?: boolean;
  puedeAdministrarPromos?: boolean;
  puedeAnalizarCostosPromos?: boolean;
  currencyInicial?: string;
} = {}) {
  const [vista, setVista] = useState<VistaPipeline>("pipeline");
  const [stages, setStages] = useState<StageDto[]>([]);
  const [currency, setCurrency] = useState(currencyInicial ?? DEFAULT_CURRENCY);
  const [leads, setLeads] = useState<BoardLead[]>([]);
  const [activeLead, setActiveLead] = useState<BoardLead | null>(null);
  const [managing, setManaging] = useState(false);
  /** Arrastre hacia una etapa perdida, esperando el motivo. */
  const [pendingLoss, setPendingLoss] = useState<{
    leadId: string;
    stageId: string;
    name: string;
  } | null>(null);
  /** Tarjeta cuyo monto se está capturando. */
  const [editandoMonto, setEditandoMonto] = useState<BoardLead | null>(null);
  /**
   * Trato abierto en el cajón. Se guarda el ID y no el objeto: así el cajón
   * lee siempre del tablero y refleja al instante lo que se cambie desde
   * dentro, en vez de enseñar una copia que envejece.
   */
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const abierto = leads.find((l) => l.id === abiertoId) ?? null;
  /** Filtros del tablero (prioridad y origen), aplicados SOLO a la vista. */
  const [filtros, setFiltros] = useState<FiltrosPipeline>(FILTROS_VACIOS);
  /** Diálogo «Nuevo trato». */
  const [creando, setCreando] = useState(false);
  /** Primera carga del tablero (hasta que responde `/api/pipeline/board`). */
  const [cargado, setCargado] = useState(false);
  const esqueletoVisible = useDiferido(!cargado && vista === "pipeline");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const refetch = useCallback(async () => {
    const res = await fetch("/api/pipeline/board").catch(() => null);
    if (!res?.ok) { setCargado(true); return; }
    const data = (await res.json()) as {
      stages: StageDto[];
      leads: BoardLead[];
      currency?: string;
    };
    if (isCurrency(data.currency)) setCurrency(data.currency);
    setStages(data.stages);
    setLeads(data.leads);
    setCargado(true);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);
  // 094 — la pestaña Promociones vive en la URL (`?vista=promociones`), como Envíos en Pedidos.
  useEffect(() => {
    if (pedidos && new URLSearchParams(window.location.search).get("vista") === "promociones") setVista("promociones");
  }, [pedidos]);
  function cambiarVista(siguiente: VistaPipeline) {
    if (siguiente === "promociones" && !pedidos) return;
    setVista(siguiente);
    const url = new URL(window.location.href);
    if (siguiente === "promociones") url.searchParams.set("vista", "promociones");
    else url.searchParams.delete("vista");
    window.history.replaceState(window.history.state, "", url);
  }

  function onDragStart(event: DragStartEvent) {
    const lead = leads.find((l) => l.id === event.active.id);
    setActiveLead(lead ?? null);
  }

  async function moverLead(
    leadId: string,
    overStage: string,
    loss?: { reason: LossReason; note: string }
  ) {
    const position = leads.filter((l) => l.stageId === overStage).length;
    // Optimista + persistencia
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, stageId: overStage, position } : l))
    );
    await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        stageId: overStage,
        position,
        ...(loss
          ? { lossReason: loss.reason, ...(loss.note ? { lossNote: loss.note } : {}) }
          : {}),
      }),
    }).catch(() => null);
    void refetch();
  }

  async function guardarMonto(leadId: string, cents: number | null) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, amountCents: cents } : l))
    );
    await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      // Sin `stageId`: esto NO mueve la tarjeta, solo escribe el importe.
      body: JSON.stringify({ amountCents: cents }),
    }).catch(() => null);
    void refetch();
  }

  async function guardarPrioridad(leadId: string, priority: PriorityValue | null) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, priority } : l))
    );
    await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ priority }),
    }).catch(() => null);
    void refetch();
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveLead(null);
    const leadId = String(event.active.id);
    const overStage = event.over ? String(event.over.id) : null;
    if (!overStage) return;
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.stageId === overStage) return;

    // Perder un trato exige motivo. Se pregunta ANTES de mover: si el dueño
    // cancela, la tarjeta ni siquiera parpadea fuera de su columna.
    const destino = stages.find((s) => s.id === overStage);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId: overStage, name: lead.contact.name });
      return;
    }

    await moverLead(leadId, overStage);
  }

  /**
   * Cambiar de etapa desde el cajón. Entra por la MISMA puerta que el
   * arrastre: perder un trato exige motivo venga de donde venga, y duplicar
   * esa regla aquí sería tener dos sitios donde olvidarla.
   */
  function moverDesdeCajon(leadId: string, stageId: string) {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.stageId === stageId) return;
    const destino = stages.find((s) => s.id === stageId);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId, name: lead.contact.name });
      return;
    }
    void moverLead(leadId, stageId);
  }

  // Los filtros se aplican SOLO a la vista: el total y el conteo de cada
  // columna salen de estos leads ya filtrados, para que el resumen no mienta.
  const leadsVisibles = leads.filter((l) =>
    cumpleFiltros({ priority: l.priority, origin: l.contact.origin }, filtros)
  );
  const filtrosActivos = hayFiltros(filtros);

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6 sm:py-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[17px] font-bold tracking-tight">Pipeline</h2>
          {pedidos && (
            <div role="group" aria-label="Secciones de Pipeline" className="flex items-center gap-1">
              <button type="button" aria-pressed={vista === "pipeline"} onClick={() => cambiarVista("pipeline")}
                className={cn("h-9 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  vista === "pipeline" ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>
                Tablero
              </button>
              <button type="button" aria-pressed={vista === "promociones"} onClick={() => cambiarVista("promociones")}
                className={cn("h-9 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  vista === "promociones" ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>
                Promociones
              </button>
            </div>
          )}
        </div>
        {vista === "pipeline" && (
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setCreando(true)}>
              <Plus className="h-4 w-4" /> Nuevo trato
            </Button>
            <Button variant="outline" size="sm" onClick={() => setManaging(true)}>
              <Settings2 className="h-4 w-4" /> Gestionar etapas
            </Button>
          </div>
        )}
      </header>

      {vista === "promociones" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <Promociones currency={currency} puedeAdministrar={puedeAdministrarPromos} puedeAnalizarCostos={puedeAnalizarCostosPromos} />
        </div>
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 sm:px-6">
        <BarraFiltrosPipeline filtros={filtros} onCambio={setFiltros} />
      </div>

      {/* El tablero se arrastra en horizontal; en el teléfono cada columna
          se detiene en su sitio (snap) para no quedar a medio camino. */}
      <div className="flex-1 snap-x snap-mandatory overflow-x-auto p-3 sm:snap-none sm:p-4">
        {!cargado ? (
          esqueletoVisible && <EsqueletoPipeline texto="Cargando pipeline…" />
        ) : (
        <DndContext
          sensors={sensors}
          onDragStart={onDragStart}
          onDragEnd={(e) => void onDragEnd(e)}
        >
          <div className="flex h-full gap-3">
            {stages.map((stage) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                tono={tonoDeEtapa(stage, stage.position)}
                currency={currency}
                filtrosActivos={filtrosActivos}
                totalLeads={leads.filter((l) => l.stageId === stage.id).length}
                onEditAmount={setEditandoMonto}
                onOpen={(l) => setAbiertoId(l.id)}
                leads={leadsVisibles
                  .filter((l) => l.stageId === stage.id)
                  .sort((a, b) => a.position - b.position)}
              />
            ))}
          </div>
          <DragOverlay>
            {activeLead ? (
              <LeadCard lead={activeLead} currency={currency} overlay />
            ) : null}
          </DragOverlay>
        </DndContext>
        )}
      </div>

      {managing && (
        <StageManager
          stages={stages}
          onClose={() => setManaging(false)}
          onChanged={() => void refetch()}
        />
      )}

      {creando && (
        <NuevoTratoDialog
          stages={stages}
          currency={currency}
          onCerrar={() => setCreando(false)}
          onCreado={() => {
            setCreando(false);
            void refetch();
          }}
        />
      )}

      {/* Va ANTES que los diálogos: con el mismo z-index, el que se pinta
          después queda encima, y el motivo de pérdida debe tapar al cajón. */}
      {abierto && (
        <LeadDrawer
          lead={abierto}
          stages={stages}
          currency={currency}
          onClose={() => setAbiertoId(null)}
          onMoveStage={(stageId) => moverDesdeCajon(abierto.id, stageId)}
          onAmount={(cents) => void guardarMonto(abierto.id, cents)}
          onPriority={(p) => void guardarPrioridad(abierto.id, p)}
        />
      )}

      {editandoMonto && (
        <AmountDialog
          leadName={editandoMonto.contact.name}
          currency={editandoMonto.currency ?? currency}
          amountCents={editandoMonto.amountCents}
          priority={editandoMonto.priority}
          onPriorityChange={(p) => {
            setEditandoMonto({ ...editandoMonto, priority: p });
            void guardarPrioridad(editandoMonto.id, p);
          }}
          onCancel={() => setEditandoMonto(null)}
          onSave={(cents) => {
            const leadId = editandoMonto.id;
            setEditandoMonto(null);
            void guardarMonto(leadId, cents);
          }}
        />
      )}

      {pendingLoss && (
        <LossReasonDialog
          leadName={pendingLoss.name}
          onCancel={() => setPendingLoss(null)}
          onConfirm={(reason, note) => {
            const { leadId, stageId } = pendingLoss;
            setPendingLoss(null);
            void moverLead(leadId, stageId, { reason, note });
          }}
        />
      )}
      </>
      )}
    </div>
  );
}

/**
 * Totales de una columna. Se calculan al pintar: un total guardado se
 * desincroniza en cuanto alguien mueve una tarjeta, y sumar unas decenas es
 * gratis. Todo en CENTAVOS enteros — el dinero jamás pasa por coma flotante.
 */
function totalesDeEtapa(leads: BoardLead[], businessCurrency: string) {
  let totalCents = 0;
  let sinMonto = 0;
  let otraMoneda = 0;

  for (const l of leads) {
    if (l.amountCents === null) {
      sinMonto++;
      continue;
    }
    if (!sumable({ amountCents: l.amountCents, currency: l.currency }, businessCurrency)) {
      otraMoneda++;
      continue;
    }
    totalCents += l.amountCents;
  }
  return { totalCents, sinMonto, otraMoneda };
}

/**
 * Tono → franja de color de la columna. Traduce el significado (lib) a tokens
 * de tema; nada de hex suelto. `brand` es el acento white-label del negocio.
 */
const TONO_STRIP: Record<TonoEtapa, string> = {
  brand: "bg-brand",
  warning: "bg-warning",
  success: "bg-success",
  danger: "bg-danger",
};

function StageColumn({
  stage,
  tono,
  leads,
  totalLeads,
  filtrosActivos,
  currency,
  onEditAmount,
  onOpen,
}: {
  stage: StageDto;
  tono: TonoEtapa;
  leads: BoardLead[];
  /** Tratos de la etapa SIN filtrar (para «mostrados de total»). */
  totalLeads: number;
  filtrosActivos: boolean;
  currency: string;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex h-full w-64 shrink-0 snap-start flex-col overflow-hidden rounded-lg border border-border-strong bg-subtle transition-[box-shadow,border-color]",
        isOver && "border-brand ring-[3px] ring-brand-soft"
      )}
    >
      {/* 089 — la franja da el color de la columna: deriva del tipo de etapa y
          de su posición, sin columna nueva en la base. */}
      <div aria-hidden className={cn("h-1 shrink-0", TONO_STRIP[tono])} />
      <div className="flex items-center justify-between px-3 py-2.5">
        <span className="flex items-center gap-1.5 text-[13.5px] font-bold tracking-tight">
          {stage.kind === "won" && <Trophy className="h-3.5 w-3.5 text-primary" />}
          {stage.kind === "lost" && (
            <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          {stage.name}
        </span>
        {/* Con filtros, «mostrados de total»: sin esto el contador diría 0 y
            escondería que la etapa sí tiene tratos, solo que filtrados. */}
        <span className="rounded-full border border-border-strong bg-background px-2 py-0.5 font-mono text-[11px] text-text-3">
          {filtrosActivos ? `${leads.length} de ${totalLeads}` : leads.length}
        </span>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {leads.map((lead) => (
          <DraggableLead
            key={lead.id}
            lead={lead}
            currency={currency}
            onEditAmount={onEditAmount}
            onOpen={onOpen}
          />
        ))}
      </div>
      <StageFooter
        leads={leads}
        currency={currency}
        totalLeads={totalLeads}
        filtrosActivos={filtrosActivos}
      />
    </div>
  );
}

/** Cuánto dinero hay en esta etapa, y qué quedó fuera de la cuenta. */
function StageFooter({
  leads,
  currency,
  totalLeads,
  filtrosActivos,
}: {
  leads: BoardLead[];
  currency: string;
  totalLeads: number;
  filtrosActivos: boolean;
}) {
  const { totalCents, sinMonto, otraMoneda } = totalesDeEtapa(leads, currency);
  const conMonto = leads.length - sinMonto - otraMoneda;
  const ocultos = totalLeads - leads.length;

  return (
    <div className="border-t px-3 py-2 text-[11px]">
      {filtrosActivos && leads.length === 0 ? (
        // Una columna vacía por el FILTRO no es «sin montos»: es que nada
        // coincide, y conviene decir cuántos tratos esconde el filtro.
        <p className="text-muted-foreground">
          Sin coincidencias · {ocultos} {ocultos === 1 ? "oculto" : "ocultos"} por el filtro
        </p>
      ) : conMonto === 0 ? (
        // Un "$0.00" aquí se lee como un error del sistema, no como un dato.
        <p className="text-muted-foreground">Sin montos capturados</p>
      ) : (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">
            Total{sinMonto > 0 ? ` · ${sinMonto} sin monto` : ""}
          </span>
          <span className="font-semibold tabular-nums">
            {formatMoneyCents(totalCents, currency)}
          </span>
        </div>
      )}
      {filtrosActivos && ocultos > 0 && leads.length > 0 && (
        <p className="mt-0.5 text-muted-foreground">
          {ocultos} {ocultos === 1 ? "oculto" : "ocultos"} por el filtro
        </p>
      )}
      {otraMoneda > 0 && (
        // Descartarlos en silencio haría que el total mintiera sin que nadie
        // pudiera notarlo.
        <p className="mt-0.5 text-warning-text">
          {otraMoneda} en otra moneda, fuera del total
        </p>
      )}
    </div>
  );
}

function DraggableLead({
  lead,
  currency,
  onEditAmount,
  onOpen,
}: {
  lead: BoardLead;
  currency: string;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      // Abrir y arrastrar conviven porque el sensor solo activa el arrastre a
      // los 6 px de movimiento: un clic quieto nunca llega a ser un arrastre.
      // Los controles de dentro de la tarjeta cortan la propagación, para que
      // tocar "+ monto" no abra además el cajón.
      onClick={() => onOpen(lead)}
      // dnd-kit ya deja el nodo con `role="button"` y `tabIndex`, pero un div
      // no dispara `click` con el teclado: sin esto, el cajón sería alcanzable
      // solo con el ratón.
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(lead);
        }
      }}
      aria-label={`Abrir el trato de ${lead.contact.name}`}
      className={cn(isDragging && "opacity-40")}
    >
      <LeadCard lead={lead} currency={currency} onEditAmount={onEditAmount} />
    </div>
  );
}

function LeadCard({
  lead,
  currency,
  overlay = false,
  onEditAmount,
}: {
  lead: BoardLead;
  currency: string;
  overlay?: boolean;
  onEditAmount?: (lead: BoardLead) => void;
}) {
  const zona = useZonaNegocio();
  return (
    <div
      className={cn(
        "cursor-grab rounded-md border border-border-strong bg-card p-3 shadow-sm transition-shadow hover:shadow-md",
        overlay && "rotate-2 shadow-pop"
      )}
    >
      <div className="flex items-center gap-2.5">
        <ContactAvatar name={lead.contact.name} seed={lead.contact.id} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-semibold">{lead.contact.name}</p>
            {lead.priority && <PriorityBadge value={lead.priority} />}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {lead.lastActivityAt
              ? `Actividad: ${formatTime(lead.lastActivityAt, { zona })}`
              : "Sin actividad"}
          </p>
        </div>
        {lead.conversationId && (
          <Link
            href={`/inbox?contact=${lead.contact.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            aria-label="Abrir conversación"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <MessageSquareText className="h-4 w-4" />
          </Link>
        )}
      </div>
      {!overlay && onEditAmount && (
        <button
          // `stopPropagation` en pointerdown: sin esto, tocar el monto empieza
          // un arrastre y el diálogo nunca abre.
          onPointerDown={(e) => e.stopPropagation()}
          // También en `click`: sin esto, tocar el monto abriría además el
          // cajón, porque el evento sigue subiendo hasta la tarjeta.
          onClick={(e) => {
            e.stopPropagation();
            onEditAmount(lead);
          }}
          className={cn(
            "mt-1.5 w-full rounded px-1 py-0.5 text-right text-xs tabular-nums hover:bg-accent",
            lead.amountCents === null
              ? "text-text-3"
              : "font-semibold text-foreground"
          )}
        >
          {lead.amountCents === null
            ? "+ monto"
            : formatMoneyCents(lead.amountCents, lead.currency ?? currency)}
        </button>
      )}
      {overlay && lead.amountCents !== null && (
        <p className="mt-1.5 text-right text-xs font-semibold tabular-nums">
          {formatMoneyCents(lead.amountCents, lead.currency ?? currency)}
        </p>
      )}
    </div>
  );
}
