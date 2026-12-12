"use client";

import { HANDOFF_LABELS } from "@/lib/eventos-hilo";
import { useCallback, useEffect, useRef, useState } from "react";
import { cacheEtapas } from "@/lib/cache-datos";
import { decidirRelectura } from "@/lib/relectura-panel";
import Link from "next/link";
import {
  Cable,
  Check,
  ChevronDown,
  ChevronRight,
  Inbox,
  Package,
  Plus,
  Power,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  externalAnswerLabel,
  externalAnswering,
  externalDown,
  type BrainStatusDto,
} from "@/lib/brain-status";
import type {
  AnuncioDto,
  ConversationDto,
  FichaDto,
  FichaValue,
  StageDto,
} from "@/lib/types";
import { cn, formatPhone } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { AnuncioOrigen } from "@/components/anuncio-origen";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { clasesSelect } from "@/components/ui/select";
import { FichaPanel } from "@/components/ficha-panel";
import { DeleteConversationDialog } from "./delete-conversation-dialog";
import { SelectorArticulo } from "./selector-articulo";

type DuracionPausa = "1h" | "manana" | "indefinida";
type PedidoPanelDto = { id: string; status: string; totalMinor: number; currency: string };
type ArticuloPedidoDto = {
  id: string; sku: string; name: string; stock: number; unit: string; active: boolean;
  imageUrl?: string | null; category?: { icon: string | null } | null;
  icon?: string | null; imageFit?: string | null; imageBg?: string | null;
};
const PEDIDO_STATUS: Record<string, string> = {
  borrador: "Borrador", confirmado: "Confirmado", preparando: "Preparando",
  entregado: "Entregado", cancelado: "Cancelado",
};

/** 076 — Las tres duraciones de la pausa manual. */
const OPCIONES_PAUSA: { valor: DuracionPausa; etiqueta: string }[] = [
  { valor: "1h", etiqueta: "1 hora" },
  { valor: "manana", etiqueta: "Hasta mañana" },
  { valor: "indefinida", etiqueta: "Indefinida" },
];

/** «En pausa hasta las 15:30», «… hasta mañana, 09:00» o «En pausa». */
function textoPausaHasta(iso: string | null): string {
  if (!iso) return "En pausa";
  const fin = new Date(iso);
  if (fin.getTime() <= Date.now()) return "En pausa · vuelve cuando el cliente escriba";
  const hora = fin.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
  const mismoDia = fin.toDateString() === new Date().toDateString();
  return mismoDia ? `En pausa hasta las ${hora}` : `En pausa hasta mañana, ${hora}`;
}

export function ContactPanel({
  conversation,
  refreshKey = 0,
  pedidos = false,
  onPatchConversation,
  onDeleteConversation,
  onClose,
}: {
  conversation: ConversationDto;
  /** Aumenta con cada evento SSE relevante: dispara un refetch en vivo. */
  refreshKey?: number;
  pedidos?: boolean;
  onPatchConversation: (patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. */
    pauseFor?: DuracionPausa;
  }) => Promise<void>;
  /** 026 — Ausente = quien mira no puede eliminar: no se le ofrece. */
  onDeleteConversation?: (alsoContact: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // 076 — Al apagar la IA se pregunta por cuánto tiempo.
  const [eligiendoPausa, setEligiendoPausa] = useState(false);
  const [notes, setNotes] = useState("");
  const [ficha, setFicha] = useState<FichaDto>({});
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [stages, setStages] = useState<StageDto[]>([]);
  const [currentStageId, setCurrentStageId] = useState<string | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  // 018: de qué anuncio llegó; null si escribió por su cuenta.
  const [anuncio, setAnuncio] = useState<AnuncioDto | null>(null);
  // Quién responde: el agente conectado (036: el CRM no trae uno), conectado
  // pero apagado, o nadie (bandeja manual). Sin esto, el toggle diría
  // «Respondiendo» cuando no contesta nadie.
  const [brain, setBrain] = useState<BrainStatusDto | null>(null);
  const [orders, setOrders] = useState<PedidoPanelDto[]>([]);
  const [inventory, setInventory] = useState<ArticuloPedidoDto[]>([]);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderFeedback, setOrderFeedback] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [orderLines, setOrderLines] = useState([{ inventoryItemId: "", quantity: "1" }]);
  // Buscador abierto: `uno` cambia el artículo de un renglón; `varios` agrega renglones.
  const [picker, setPicker] = useState<{ modo: "uno"; line: number } | { modo: "varios" } | null>(null);
  // Renglón cuyo campo de cantidad recibe el foco tras agregar artículos.
  const [enfocarCantidad, setEnfocarCantidad] = useState<number | null>(null);

  useEffect(() => {
    if (enfocarCantidad === null) return;
    document
      .querySelector<HTMLInputElement>(`[data-cantidad="${enfocarCantidad}"]`)
      ?.focus();
    setEnfocarCantidad(null);
  }, [enfocarCantidad]);

  const contactId = conversation.contact.id;

  const loadOrders = useCallback(async () => {
    if (!pedidos) return;
    const response = await fetch(`/api/orders?contactId=${encodeURIComponent(contactId)}`).catch(() => null);
    if (!response?.ok) return;
    const data = await response.json() as { orders: PedidoPanelDto[] };
    setOrders(data.orders);
  }, [contactId, pedidos]);

  // Hasta donde se sabe, contesta: el CRM le despacha (agente conectado e
  // interruptor encendido) y, si hay /health, está en línea.
  const externalActive = brain ? externalAnswering(brain) : false;
  // El control es la FUENTE DE VERDAD de la conversación: el agente conectado
  // (por despacho o por /api/bot/*) respeta este flag, así que el toggle opera
  // siempre — `externalActive` solo matiza el texto.
  const aiActive = conversation.aiEnabled && !conversation.handoffAt;
  // Sin cerebro que conteste (agente apagado, sin despacho o su /health caído),
  // el interruptor de la conversación no significa nada: se muestra apagado.
  // Mientras el estado no ha llegado, no se afirma nada.
  const sinAgente = brain !== null && !externalActive;

  // Aparte del resto: consultar el /health del cerebro externo puede tardar
  // hasta 2 s, y eso no debe demorar la etapa ni la ficha.
  const loadBrain = useCallback(async () => {
    const b = await fetch("/api/agent/brain-status")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (b) setBrain(b);
  }, []);

  // Carga inicial (incluye notas): se re-ejecuta al cambiar de contacto.
  const refetch = useCallback(async () => {
    void loadBrain();
    const [detail, stagesRes] = await Promise.all([
      fetch(`/api/contacts/${contactId}`).then((r) => (r.ok ? r.json() : null)),
      cacheEtapas.obtener(),
    ]).catch(() => [null, null]);
    if (detail) {
      setNotes(detail.contact?.notes ?? "");
      setFicha(detail.contact?.ficha ?? {});
      setCurrentStageId(detail.stage?.id ?? null);
      setLeadId(detail.lead?.id ?? null);
      setAnuncio(detail.anuncio ?? null);
    }
    if (stagesRes) setStages(stagesRes.stages);
    setNotesLoaded(true);
  }, [contactId, loadBrain]);

  // Refetch en vivo (etapa/lead + quién responde) SIN tocar las notas, para
  // no pisar lo que el operador esté escribiendo. Lo dispara el SSE.
  const refreshLive = useCallback(async () => {
    void loadBrain();
    const detail = await fetch(`/api/contacts/${contactId}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (detail) {
      // La ficha SÍ se refresca en vivo: el agente la va llenando mientras la
      // conversación ocurre, y verla aparecer sola es justo para lo que sirve.
      // No pisa una edición a medias — el borrador vive dentro del panel.
      setFicha(detail.contact?.ficha ?? {});
      setCurrentStageId(detail.stage?.id ?? null);
      setLeadId(detail.lead?.id ?? null);
      // La imagen del creativo se copia después de que entra el mensaje: este
      // refetch en vivo es lo que la hace aparecer sin recargar.
      setAnuncio(detail.anuncio ?? null);
    }
  }, [contactId, loadBrain]);

  // `refreshKey` con el que la carga inicial se pidió: si no ha cambiado, esa
  // carga ya trajo el estado fresco y repetirla (brain-status + contacto) sería
  // pedir lo mismo dos veces al abrir el chat.
  const refreshKeyRef = useRef(refreshKey);
  refreshKeyRef.current = refreshKey;
  const claveCargada = useRef<number | null>(null);

  useEffect(() => {
    setNotesLoaded(false);
    // Al cambiar de contacto no puede asomarse el anuncio del anterior.
    setAnuncio(null);
    claveCargada.current = refreshKeyRef.current;
    void refetch();
  }, [refetch]);

  useEffect(() => {
    // Un evento llegó durante o después de la carga: se relee en vivo.
    const d = decidirRelectura({
      notesLoaded,
      claveCargada: claveCargada.current,
      refreshKey,
    });
    claveCargada.current = d.claveCargada;
    if (d.releer) void refreshLive();
  }, [refreshKey, notesLoaded, refreshLive]);

  useEffect(() => { void loadOrders(); }, [loadOrders, refreshKey]);

  async function openOrderForm() {
    setCreatingOrder((open) => !open);
    setPicker(null);
    if (inventory.length) return;
    const response = await fetch("/api/inventory").catch(() => null);
    if (!response?.ok) {
      setOrderFeedback("No se pudo cargar el catálogo. Revisa que tenga artículos.");
      return;
    }
    const data = await response.json() as { items: ArticuloPedidoDto[] };
    setInventory(data.items.filter((item) => item.active));
    if (data.items.length === 0) setOrderFeedback("Agrega artículos desde Inventario antes de crear un pedido.");
  }

  async function createOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lines = orderLines.map((line) => ({
      inventoryItemId: line.inventoryItemId,
      quantity: Number(line.quantity),
    }));
    if (lines.some((line) => !line.inventoryItemId || !Number.isInteger(line.quantity) || line.quantity < 1)) {
      setOrderFeedback("Elige un artículo y una cantidad entera positiva por renglón.");
      return;
    }
    setSavingOrder(true);
    setOrderFeedback("");
    const response = await fetch("/api/orders", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactId, conversationId: conversation.id,
        deliveryAddress: deliveryAddress.trim() || undefined, lines,
      }),
    }).catch(() => null);
    setSavingOrder(false);
    if (!response?.ok) {
      setOrderFeedback("No se pudo crear el borrador. Revisa el catálogo y vuelve a intentar.");
      return;
    }
    const data = await response.json() as { order: { id: string } };
    setOrderFeedback(`Borrador creado: ${data.order.id}`);
    setCreatingOrder(false);
    setOrderLines([{ inventoryItemId: "", quantity: "1" }]);
    setDeliveryAddress("");
    await loadOrders();
  }

  function elegirArticulos(elegidos: ArticuloPedidoDto[]) {
    if (!picker || elegidos.length === 0) return;
    if (picker.modo === "uno") {
      const primero = elegidos[0];
      if (!primero) return;
      setOrderLines((prev) =>
        prev.map((l, i) => (i === picker.line ? { ...l, inventoryItemId: primero.id } : l))
      );
    } else {
      // Un renglón vacío se reemplaza, no queda huérfano junto a los nuevos.
      const conDatos = orderLines.filter((l) => l.inventoryItemId);
      const nuevos = elegidos.map((item) => ({ inventoryItemId: item.id, quantity: "1" }));
      setOrderLines([...conDatos, ...nuevos]);
      setEnfocarCantidad(conDatos.length);
    }
    setPicker(null);
  }

  async function moveToStage(stageId: string) {
    if (!leadId || stageId === currentStageId) return;
    setCurrentStageId(stageId); // optimista
    await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stageId, position: 0 }),
    }).catch(() => null);
    void refreshLive();
  }

  /** Manda SOLO lo que cambió: el servidor hace merge (ver `server/bot/ficha`). */
  async function saveFicha(patch: Record<string, FichaValue | null>) {
    setFicha((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      return next; // optimista: el refetch de abajo confirma
    });
    await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ficha: patch }),
    }).catch(() => null);
    void refreshLive();
  }

  async function saveNotes() {
    setSavingNotes(true);
    await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ notes }),
    }).catch(() => null);
    setSavingNotes(false);
  }

  const currentIndex = stages.findIndex((s) => s.id === currentStageId);

  // Artículos ya en el pedido: el buscador los deja fuera de la lista y los
  // muestra en un resumen plegable. Al cambiar UN renglón, el suyo sigue
  // elegible para que su valor actual se vea.
  const articulosEnPedido = new Map<string, number>();
  orderLines.forEach((line, i) => {
    if (!line.inventoryItemId) return;
    if (picker?.modo === "uno" && i === picker.line) return;
    articulosEnPedido.set(line.inventoryItemId, i + 1);
  });

  return (
    <div className="flex h-full flex-col">
      {/* Por debajo de xl el panel flota (bg-popover, ver InboxClient): su
          cabecera va del mismo tono para no dejar una franja más oscura. */}
      <header className="sticky top-0 flex items-center justify-between border-b bg-background px-4 py-3 max-xl:bg-popover">
        <h3 className="kicker text-text-2">Detalles</h3>
        <button
          onClick={onClose}
          aria-label="Ocultar panel"
          className="-mr-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-md text-text-3 transition-colors hover:bg-accent hover:text-foreground"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
        {/* Contacto */}
        <section className="border-b p-4">
          <div className="flex items-center gap-3">
            <ContactAvatar
              name={conversation.contact.name}
              seed={conversation.contact.id}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight">
                {conversation.contact.name}
              </p>
              <p className="text-xs text-text-3">
                {formatPhone(conversation.contact.phone)}
              </p>
            </div>
          </div>

          {conversation.handoffAt && (
            <div className="mt-3 rounded-md border border-warning-soft bg-warning-tint p-3">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-warning-text">
                <UserRound className="h-4 w-4" strokeWidth={1.7} /> Atención humana
              </p>
              <p className="mt-1 text-xs text-warning-text opacity-80">
                {HANDOFF_LABELS[conversation.handoffReason ?? ""] ??
                  "La IA está en pausa en esta conversación."}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 w-full"
                onClick={() => void onPatchConversation({ reactivate: true })}
              >
                Reactivar IA
              </Button>
            </div>
          )}

          <div className="mt-3 rounded-md border bg-subtle px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium">IA en esta conversación</p>
                <p className="text-[11px] text-text-3">
                  {conversation.handoffAt
                    ? "En pausa · atención humana"
                    : !conversation.aiEnabled
                      ? textoPausaHasta(conversation.aiPausedUntil)
                      : externalActive
                        ? "Respondiendo"
                        : sinAgente
                          ? "Sin agente conectado"
                          : "Comprobando…"}
                </p>
              </div>
              <Switch
                size="sm"
                checked={aiActive && !sinAgente}
                disabled={sinAgente}
                label="IA en esta conversación"
                onCheckedChange={() => {
                  if (aiActive) {
                    // 076: apagar pregunta por cuánto; encender es inmediato.
                    setEligiendoPausa((v) => !v);
                    return;
                  }
                  // Encender saca también del traspaso: el interruptor dice
                  // «en pausa» y encenderlo es «que vuelva la IA».
                  void onPatchConversation(
                    conversation.handoffAt ? { reactivate: true } : { aiEnabled: true }
                  );
                }}
              />
            </div>

            {eligiendoPausa && aiActive && (
              <div
                role="group"
                aria-label="Pausar la IA"
                className="mt-2.5 rounded-md border bg-background p-2.5"
              >
                <p className="text-[12px] font-medium">¿Por cuánto tiempo pausas la IA?</p>
                <p className="mt-0.5 text-[11px] text-text-3">
                  Al terminar, vuelve a contestar cuando el cliente escriba.
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {OPCIONES_PAUSA.map((o) => (
                    <Button
                      key={o.valor}
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEligiendoPausa(false);
                        void onPatchConversation({ aiEnabled: false, pauseFor: o.valor });
                      }}
                    >
                      {o.etiqueta}
                    </Button>
                  ))}
                </div>
                <button
                  type="button"
                  className="mt-2 text-[11px] text-text-3 underline underline-offset-2 hover:text-foreground"
                  onClick={() => setEligiendoPausa(false)}
                >
                  Cancelar
                </button>
              </div>
            )}

            {brain && externalActive ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-text-3">
                <Cable className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                {externalAnswerLabel(brain)}
              </p>
            ) : brain && brain.dispatch.active && externalDown(brain) ? (
              <div className="mt-2.5 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-2.5">
                <Cable
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text"
                  strokeWidth={1.7}
                />
                <p className="text-[11px] leading-relaxed text-warning-text">
                  Tu agente no está en línea: nadie contesta en automático hasta
                  que vuelva.
                  <Link
                    href="/agent"
                    className="ml-1 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                  >
                    Ver en Agente →
                  </Link>
                </p>
              </div>
            ) : brain && brain.dispatch.active ? (
              <div className="mt-2.5 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-2.5">
                <Power
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text"
                  strokeWidth={1.7}
                />
                <p className="text-[11px] leading-relaxed text-warning-text">
                  Tu agente está conectado pero apagado: contestas tú.
                  <Link
                    href="/agent"
                    className="ml-1 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                  >
                    Encenderlo →
                  </Link>
                </p>
              </div>
            ) : brain ? (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-text-3">
                <Inbox className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                <span>
                  Bandeja manual: sin agente conectado, contestas tú.{" "}
                  <Link
                    href="/agent"
                    className="whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                  >
                    Ver en Agente →
                  </Link>
                </span>
              </p>
            ) : null}
          </div>

          {anuncio && (
            <div className="mt-3">
              <AnuncioOrigen anuncio={anuncio} />
            </div>
          )}
        </section>

        {/* Stepper de etapa */}
        {stages.length > 0 && leadId && (
          <section className="border-b p-4">
            <p className="kicker mb-3">Etapa del pipeline</p>
            <ol>
              {stages.map((s, i) => {
                const done = currentIndex >= 0 && i < currentIndex;
                const current = s.id === currentStageId;
                return (
                  <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < stages.length - 1 && (
                      <span
                        className={cn(
                          "absolute left-[7px] top-4 h-full w-px",
                          done ? "bg-brand" : "bg-border-strong"
                        )}
                      />
                    )}
                    <button
                      onClick={() => void moveToStage(s.id)}
                      aria-label={`Mover a ${s.name}`}
                      className={cn(
                        "relative z-10 mt-0.5 flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full transition-colors",
                        done && "bg-brand text-brand-fg",
                        current && "bg-brand ring-4 ring-brand-soft",
                        !done && !current && "border border-border-strong bg-background hover:border-brand"
                      )}
                    >
                      {done && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </button>
                    <button
                      onClick={() => void moveToStage(s.id)}
                      className={cn(
                        "text-left text-[13px]",
                        current ? "font-[650] text-brand-text" : "text-text-2 hover:text-foreground"
                      )}
                    >
                      {s.name}
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Pedidos: el mismo identificador que ven Pedidos y el detalle del
            Pipeline. La dirección vive solo en el pedido; aquí no se guarda. */}
        {pedidos && (
          <section className="border-b p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="flex items-center gap-1.5 kicker">
                <Package className="h-3.5 w-3.5" /> Pedidos
              </p>
              <Button size="sm" variant="ghost" onClick={() => void openOrderForm()}>
                <Plus className="mr-1 h-4 w-4" /> {creatingOrder ? "Cerrar" : "Nuevo"}
              </Button>
            </div>
            {orderFeedback && (
              <p role="status" className="mb-2 break-words text-xs text-text-2">{orderFeedback}</p>
            )}
            {orders.length > 0 && (
              <ul className="space-y-1.5">
                {orders.map((order) => (
                  <li key={order.id}>
                    <Link
                      href={`/orders?pedido=${order.id}`}
                      className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-2 text-xs hover:bg-accent"
                    >
                      <span className="truncate font-mono text-foreground">{order.id}</span>
                      <span className="shrink-0 text-text-3">
                        {PEDIDO_STATUS[order.status] ?? order.status}
                        {order.status !== "borrador"
                          ? ` · ${formatMoneyCents(order.totalMinor, order.currency)}`
                          : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {creatingOrder && (
              <form onSubmit={createOrder} className="mt-2 space-y-2">
                {orderLines.map((line, index) => {
                  const articulo = inventory.find((item) => item.id === line.inventoryItemId);
                  return (
                    <div key={index} className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label={`Artículo del renglón ${index + 1}`}
                        title={articulo ? `${articulo.name} · ${articulo.sku}` : undefined}
                        onClick={() => setPicker({ modo: "uno", line: index })}
                        className={cn(
                          clasesSelect({ size: "chip" }),
                          "flex min-w-0 flex-1 items-center justify-between gap-1 pr-2 text-left"
                        )}
                      >
                        <span className={cn("truncate", !articulo && "text-text-3")}>
                          {articulo ? articulo.name : "Artículo…"}
                        </span>
                        <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-text-3" />
                      </button>
                      <Input
                        aria-label={`Cantidad del renglón ${index + 1}`}
                        data-cantidad={index}
                        className="h-8 w-16 text-xs"
                        type="number"
                        min="1"
                        step="1"
                        value={line.quantity}
                        onChange={(e) =>
                          setOrderLines((prev) =>
                            prev.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l))
                          )
                        }
                      />
                      <button
                        type="button"
                        aria-label={`Quitar renglón ${index + 1}`}
                        onClick={() =>
                          setOrderLines((prev) => {
                            const resto = prev.filter((_, i) => i !== index);
                            // Siempre queda al menos un renglón para elegir.
                            return resto.length > 0 ? resto : [{ inventoryItemId: "", quantity: "1" }];
                          })
                        }
                        className="rounded px-1.5 text-text-3 hover:text-foreground"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPicker({ modo: "varios" })}
                    className="text-xs text-brand-text underline underline-offset-2 hover:text-brand"
                  >
                    Agregar artículos…
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderLines((prev) => [...prev, { inventoryItemId: "", quantity: "1" }])}
                    className="text-xs text-text-3 underline underline-offset-2 hover:text-foreground"
                  >
                    Renglón vacío
                  </button>
                </div>
                <Textarea
                  rows={2}
                  placeholder="Dirección de entrega (solo en este pedido)"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button size="sm" type="submit" disabled={savingOrder}>
                    {savingOrder ? "Creando…" : "Crear borrador"}
                  </Button>
                </div>
              </form>
            )}
            {picker !== null && (
              <SelectorArticulo
                items={inventory}
                bloqueados={articulosEnPedido}
                multiple={picker.modo === "varios"}
                onCancel={() => setPicker(null)}
                onPick={elegirArticulos}
              />
            )}
          </section>
        )}

        {/* Ficha: lo que se SABE del lead. Va antes de Notas —lo que alguien
            OPINA— porque es lo que se consulta a mitad de una conversación. */}
        <FichaPanel ficha={ficha} onSave={saveFicha} />

        {/* Notas */}
        <section className={cn("p-4", onDeleteConversation && "border-b")}>
          <p className="kicker mb-2">Notas del contacto</p>
          <Textarea
            rows={5}
            placeholder="Lo fijo del cliente: dirección, cómo prefiere pagar… (lo de esta conversación va en Nota interna)"
            value={notes}
            disabled={!notesLoaded}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Button
            size="sm"
            variant="secondary"
            className="mt-2"
            disabled={savingNotes || !notesLoaded}
            onClick={() => void saveNotes()}
          >
            {savingNotes ? "Guardando…" : "Guardar notas del contacto"}
          </Button>
        </section>

        {/* 026 — Al fondo y sin color de alarma: está a la mano de quien la
            busca, no en el camino de quien solo vino a leer la ficha. */}
        {onDeleteConversation && (
          <section className="p-4">
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="flex items-center gap-1.5 rounded text-[13px] text-text-3 transition-colors hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
              Eliminar conversación…
            </button>
          </section>
        )}
      </div>

      {confirmingDelete && onDeleteConversation && (
        <DeleteConversationDialog
          contactName={conversation.contact.name}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={onDeleteConversation}
        />
      )}
    </div>
  );
}
