"use client";

import { HANDOFF_LABELS } from "@/lib/eventos-hilo";
import { useCallback, useEffect, useRef, useState } from "react";
import { cacheEtapas } from "@/lib/cache-datos";
import { decidirRelectura } from "@/lib/relectura-panel";
import Link from "next/link";
import {
  Ban,
  Bot,
  Cable,
  ClipboardList,
  ChevronRight,
  History,
  Inbox,
  Package,
  Plus,
  Power,
  Route,
  Shield,
  StickyNote,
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
import { AnuncioOrigen } from "@/components/anuncio-origen";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { Pestanas } from "@/components/ui/pestanas";
import { Tooltip } from "@/components/ui/tooltip";
import { FichaPanel } from "@/components/ficha-panel";
import { OrigenContacto } from "./origen-contacto";
import { DatosDelCliente } from "@/components/contacts/datos-contacto";
import { esOrigenContacto, type OrigenContacto as ValorOrigen } from "@/lib/origen-contacto";
import { DeleteConversationDialog } from "./delete-conversation-dialog";
import { MenuMasPanel, type AccionMenuPanel } from "./menu-mas-panel";
import { DialogoPrivacidad } from "@/components/privacidad/dialogo-privacidad";
import { resumenNotas } from "@/lib/resumen-panel";
import { PanelPedidos } from "./panel-pedidos";
import { usePedidoUrl } from "./use-pedido-url";
import { PedidosActuales } from "./pedidos-actuales";
import { saldosVistaSinDeuda, useSaldosContacto } from "@/components/orders/use-saldos-contacto";
import type { PedidoPanelDto } from "./panel-pedidos-partes";
import { alcanceMenu, registroVigente, type RegistroPedidoAbierto } from "@/lib/pedido-abierto-menu";
import { RUTA_TODOS_LOS_PEDIDOS, hayBorrador, leerPestana, pedidosActuales, pedidosAnteriores, type PestanaPanel } from "@/lib/pedidos-ui";
import { useZonaNegocio } from "@/components/zona-negocio";
import { fechaCivilEnZona, formatearHora, hoyEnZona } from "@/lib/fechas";
import { cachePedidosDe, debeReleerPorEvento } from "@/lib/cache-pedidos";

const CLAVE_PESTANA = "panel-contacto-pestana";

type DuracionPausa = "1h" | "manana" | "indefinida";
/** 076 — Las tres duraciones de la pausa manual. */
const OPCIONES_PAUSA: { valor: DuracionPausa; etiqueta: string }[] = [
  { valor: "1h", etiqueta: "1 hora" },
  { valor: "manana", etiqueta: "Hasta mañana" },
  { valor: "indefinida", etiqueta: "Indefinida" },
];

/** «En pausa hasta las 15:30», «… hasta mañana, 09:00» o «En pausa». */
function textoPausaHasta(iso: string | null, zona: string): string {
  if (!iso) return "En pausa";
  const fin = new Date(iso);
  if (fin.getTime() <= Date.now()) return "En pausa · vuelve cuando el cliente escriba";
  const hora = formatearHora(fin, { zona });
  const mismoDia = fechaCivilEnZona(fin, zona) === hoyEnZona(new Date(), zona);
  return mismoDia ? `En pausa hasta las ${hora}` : `En pausa hasta mañana, ${hora}`;
}

export function ContactPanel({
  conversation,
  refreshKey = 0,
  pedidos = false,
  agenteIa = false,
  cobroPedido,
  onCobroAbierto,
  panelAbierto,
  onAbrirPanel,
  onPatchConversation,
  onDeleteConversation,
  onClose,
  puedePrivacidad = false,
}: {
  conversation: ConversationDto;
  /** 118 — Propietario/Administrador: acciones de privacidad en el menú ⋮. */
  puedePrivacidad?: boolean;
  /** 2.2 — Módulo de agente de IA activado. Con false no hay tarjetas ni acciones de IA. */
  agenteIa?: boolean;
  /** Aumenta con cada evento SSE relevante: dispara un refetch en vivo. */
  refreshKey?: number;
  pedidos?: boolean;
  /** 134 — La franja de saldo pide este pedido en Cobro; se avisa al atenderlo. */
  cobroPedido?: { orderId: string } | null;
  onCobroAbierto?: () => void;
  /** 103 — Si el panel está a la vista: solo entonces el pedido va en la dirección. */
  panelAbierto: boolean;
  onAbrirPanel: () => void;
  onPatchConversation: (patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. */
    pauseFor?: DuracionPausa;
  }) => Promise<void>;
  /** 026 — Ausente = quien mira no puede eliminar: no se le ofrece. Solo hilo. */
  onDeleteConversation?: () => Promise<string | null>;
  onClose: () => void;
}) {
  const zona = useZonaNegocio();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [privacidad, setPrivacidad] = useState(false);
  // 076 — Al apagar la IA se pregunta por cuánto tiempo.
  const [eligiendoPausa, setEligiendoPausa] = useState(false);
  const [notes, setNotes] = useState("");
  const [ficha, setFicha] = useState<FichaDto>({});
  const [notesLoaded, setNotesLoaded] = useState(false);
  // 087 — Origen del cliente (lista cerrada); null = sin dato.
  const [origen, setOrigen] = useState<ValorOrigen | null>(null);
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
  // Los pedidos se guardan con el contacto al que pertenecen: al cambiar de
  // contacto no se asoman los del anterior mientras llegan los nuevos.
  const [ordersState, setOrdersState] = useState<{ contactId: string; list: PedidoPanelDto[]; currency: string | null } | null>(null);
  const [pestana, setPestana] = useState<PestanaPanel>("detalles");
const [pedidoAbierto, setPedidoAbierto] = useState<RegistroPedidoAbierto | null>(null);
  // Petición desde «Pedidos actuales»: qué abrir en la pestaña Pedidos.
  const [solicitud, setSolicitud] = useState<{ id: string | null; n: number; historial?: boolean; nuevo?: boolean; cobro?: boolean; aviso?: string } | null>(null);

  // La pestaña elegida se recuerda; se lee tras montar para no desajustar la hidratación.
  useEffect(() => {
    try { setPestana(leerPestana(localStorage.getItem(CLAVE_PESTANA))); } catch { /* sin storage */ }
  }, []);
  // 103 — Declarado después de leer la preferencia: el enlace manda sobre ella.
  const urlPedido = usePedidoUrl({
    activo: pedidos,
    contactId: conversation.contact.id,
    pestana,
    panelAbierto,
    onPedir: () => { setPestana("pedidos"); onAbrirPanel(); },
    onAbrir: (id, aviso) => setSolicitud((s) => ({ id, n: (s?.n ?? 0) + 1, aviso })),
  });
  function elegirPestana(p: PestanaPanel) {
    urlPedido.cancelar();
    setPestana(p);
    try { localStorage.setItem(CLAVE_PESTANA, p); } catch { /* modo privado */ }
  }

  const contactId = conversation.contact.id;
  const orders = ordersState?.contactId === contactId ? ordersState.list : [];
  const moneda = ordersState?.contactId === contactId ? ordersState.currency : null;
  // Los saldos se leen aparte de la lista: no la bloquean y, si fallan, no se confunden con «sin saldo».
  const saldosLeidos = useSaldosContacto(contactId, pedidos);
  const saldos = conversation.isTest ? saldosVistaSinDeuda(contactId) : saldosLeidos;
  const recargarSaldos = saldosLeidos.recargar;

  /** Cambia a la pestaña Pedidos y pide abrir un pedido (o la lista con `null`). */
  function abrirPedidos(id: string | null, historial = false, nuevo = false, cobro = false) {
    elegirPestana("pedidos");
    setSolicitud((s) => ({ id, n: (s?.n ?? 0) + 1, historial, nuevo, cobro }));
  }
  const ordersCargados = ordersState?.contactId === contactId;

  useEffect(() => {
    if (!cobroPedido) return;
    abrirPedidos(cobroPedido.orderId, false, false, true);
    onCobroAbierto?.();
    // Solo una petición nueva dispara; `abrirPedidos` se recrea en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cobroPedido]);

  // Lecturas de la lista: numeradas para que una respuesta vieja nunca pise a
  // una más nueva; `fresco` descarta la caché (tras escribir o por un evento).
  const secPedidos = useRef({ pedida: 0, aplicada: 0 });
  const ultimaCargaPedidos = useRef<number | null>(null);
  const loadOrders = useCallback(async (fresco = true) => {
    if (!pedidos) return;
    const numero = ++secPedidos.current.pedida;
    const cache = cachePedidosDe(contactId);
    if (fresco) cache.invalidar();
    // Los saldos van por su lado: su demora o fallo no retiene la lista de pedidos.
    void recargarSaldos();
    const data = await cache.obtener();
    if (!data || numero < secPedidos.current.aplicada) return;
    secPedidos.current.aplicada = numero;
    ultimaCargaPedidos.current = Date.now();
    setOrdersState({ contactId, list: data.orders, currency: data.currency ?? null });
  }, [contactId, pedidos, recargarSaldos]);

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
  // hasta 2 s, y eso no debe demorar la etapa ni la ficha. Sin módulo de IA
  // activado no se llama a ninguna API del agente.
  const loadBrain = useCallback(async () => {
    if (!agenteIa) return;
    const b = await fetch("/api/agent/brain-status")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (b) setBrain(b);
  }, [agenteIa]);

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
      setOrigen(esOrigenContacto(detail.contact?.origin) ? detail.contact.origin : null);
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

  // Carga inicial por contacto (con caché y promesa compartida)…
  useEffect(() => { void loadOrders(false); }, [loadOrders]);
  // …y después solo un evento SSE la repite, acotado por tiempo: el bus no
  // distingue eventos de pedido. Las escrituras propias releen por `onRecargar`.
  const claveEventoPedidos = useRef(refreshKey);
  useEffect(() => {
    if (claveEventoPedidos.current === refreshKey) return;
    claveEventoPedidos.current = refreshKey;
    if (debeReleerPorEvento({
      habilitado: pedidos, ultimaCarga: ultimaCargaPedidos.current, ahora: Date.now(),
      hayEnCurso: pedidosActuales(ordersState?.contactId === contactId ? ordersState.list : []).length > 0,
    })) void loadOrders(true);
    // `ordersState` se lee solo para decidir; no debe disparar este efecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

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

  async function guardarOrigen(nuevo: ValorOrigen | null) {
    const anterior = origen;
    setOrigen(nuevo); // optimista; si el servidor lo rechaza, vuelve el anterior
    const r = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin: nuevo }),
    }).catch(() => null);
    if (!r?.ok) setOrigen(anterior);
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

  const etapaActual = stages.find((s) => s.id === currentStageId);

  const detalles = (
    <>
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

          {/* 2.2 · A — En modo manual no queda ninguna etiqueta de traspaso
              por `handoffAt`: las dos tarjetas de IA y su rastro desaparecen;
              la espera real del cliente se ve en la lista y «Esperando». */}

          {agenteIa && conversation.handoffAt && (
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

          {agenteIa && (
          <div className="mt-3 rounded-md border bg-subtle px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[13px] font-medium">
                  <Bot className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  IA en esta conversación
                </p>
                <p className="text-[11px] text-text-3">
                  {conversation.handoffAt
                    ? "En pausa · atención humana"
                    : !conversation.aiEnabled
                      ? textoPausaHasta(conversation.aiPausedUntil, zona)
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
          )}

          {anuncio && (
            <div className="mt-3">
              <AnuncioOrigen anuncio={anuncio} />
            </div>
          )}
        </section>

        {/* 080 — Pedidos en curso y resumen, entre la IA y la etapa. */}
        {pedidos && (
          <PedidosActuales
            saldos={saldos}
            onCobro={(id) => abrirPedidos(id, false, false, true)}
            pedidos={orders}
            cargado={ordersCargados}
            onAbrir={(id) => abrirPedidos(id)}
            onVerTodos={() => abrirPedidos(null)}
          />
        )}

        {/* Pipeline del cliente: el orden de las etapas no es un historial. */}
        {stages.length > 0 && leadId && (
          <SeccionPlegable
            titulo="Pipeline del cliente"
            icono={<Route className="h-4 w-4" />}
            resumen={etapaActual?.name ?? "Sin etapa"}
            clave="detalles-etapa"
            className="border-b px-3 py-1 pb-2"
          >
            <ol role="list" aria-label="Etapas del pipeline" className="px-1 pb-2 pt-1">
              {stages.map((s, i) => {
                const actual = s.id === currentStageId;
                const ultima = i === stages.length - 1;
                return (
                  <li key={s.id} className="relative">
                    {/* Hilo continuo entre marcadores: del centro del marcador
                        de esta fila al borde inferior; el marcador lo tapa. */}
                    {!ultima && (
                      <span
                        aria-hidden
                        className="absolute bottom-0 left-4 top-5 w-px -translate-x-1/2 bg-border-strong"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void moveToStage(s.id)}
                      aria-current={actual ? "step" : undefined}
                      aria-label={actual ? s.name : `Mover a ${s.name}`}
                      className={cn(
                        "flex min-h-11 w-full items-start gap-3 rounded-md py-2.5 pl-2 pr-2 text-left text-[13px] leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        actual ? "font-semibold text-foreground" : "text-text-2 hover:text-foreground"
                      )}
                    >
                      <span aria-hidden className="relative flex h-5 w-4 shrink-0 items-center justify-center">
                        <span
                          className={cn(
                            "h-3 w-3 rounded-full border",
                            actual ? "border-brand bg-brand" : "border-border-strong bg-background"
                          )}
                        />
                      </span>
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.name}</span>
                      {actual && (
                        <span aria-hidden className="shrink-0 pt-px text-xs font-medium text-brand-text">Actual</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </SeccionPlegable>
        )}

        <OrigenContacto valor={origen} onCambio={(o) => void guardarOrigen(o)} deshabilitado={!notesLoaded} />

        <DatosDelCliente key={contactId} contactId={contactId} />

        {/* Ficha: lo que se SABE del lead. Va antes de Notas —lo que alguien
            OPINA— porque es lo que se consulta a mitad de una conversación. */}
        <FichaPanel plegable ficha={ficha} onSave={saveFicha} />

        {/* Notas del contacto: plegable como la Ficha, cerrada por defecto. */}
        <SeccionPlegable
          titulo="Notas del contacto"
          icono={<StickyNote className="h-4 w-4" />}
          resumen={notesLoaded ? resumenNotas(notes) : undefined}
          clave="detalles-notas"
          className="px-3 py-1 pb-3"
        >
          <div className="px-1 pb-2 pt-1">
            <Textarea
              rows={5}
              aria-label="Notas del contacto"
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
          </div>
        </SeccionPlegable>
    </>
  );

  // Un solo menú ⋮ para ambas pestañas: historial de pedidos (con PEDIDOS) y
  // eliminar (solo quien hoy tiene permiso). No hay paleta de acciones en la
  // app, así que no se ofrece «Buscar acción».
  const accionesMenu: AccionMenuPanel[] = [];
  if (pedidos && orders.length > 0) {
    accionesMenu.push({
      clave: "historial",
      etiqueta: `Historial de pedidos (${pedidosAnteriores(orders).length})`,
      icono: <History className="h-4 w-4 text-text-3" />,
      onSelect: () => abrirPedidos(null, true),
    });
  }
  if (pedidos) {
    accionesMenu.push({
      clave: "ver-todos-pedidos",
      etiqueta: "Ver todos los pedidos",
      icono: <ClipboardList className="h-4 w-4 text-text-3" />,
      href: RUTA_TODOS_LOS_PEDIDOS,
    });
    accionesMenu.push({
      clave: "gestionar-inventario",
      etiqueta: "Gestionar inventario",
      icono: <Package className="h-4 w-4 text-text-3" />,
      href: "/inventory",
    });
  }
  // Pedido abierto en la pestaña Pedidos: su propio grupo, solo mientras vale.
  const pedidoVigente = registroVigente(pedidoAbierto, contactId, pestana);
  if (pedidoVigente) {
    accionesMenu.push({
      clave: "cancelar-pedido",
      etiqueta: "Cancelar pedido…",
      icono: <Ban className="h-4 w-4" />,
      grupo: `Pedido ${pedidoVigente.folio}`,
      deshabilitada: pedidoVigente.deshabilitado,
      onSelect: pedidoVigente.onCancelar,
      destructiva: true,
    });
  }
  const alcance = alcanceMenu(contactId, pestana, pedidoVigente);
  if (puedePrivacidad) {
    accionesMenu.push({
      clave: "privacidad-datos",
      etiqueta: "Privacidad y datos",
      icono: <Shield className="h-4 w-4 text-text-3" />,
      onSelect: () => setPrivacidad(true),
    });
  }
  if (onDeleteConversation) {
    accionesMenu.push({
      clave: "eliminar",
      etiqueta: "Eliminar conversación…",
      icono: <Trash2 className="h-4 w-4" />,
      onSelect: () => setConfirmingDelete(true),
      destructiva: true,
    });
  }

  const botonOcultar = (
    <Tooltip texto="Ocultar panel">
      {(d) => (
        <button
          onClick={onClose}
          aria-label="Ocultar panel"
          aria-describedby={d}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-text-3 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.7} aria-hidden />
        </button>
      )}
    </Tooltip>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {pedidos ? (
        <Pestanas
          className="flex min-h-0 flex-1 flex-col"
          variante="subrayada"
          etiqueta="Secciones del panel"
          activa={pestana}
          onCambio={elegirPestana}
          // Una sola fila como en la maqueta: pestañas a la izquierda; «+», ⋮ y
          // ocultar a la derecha. Por debajo de xl el panel flota (bg-popover).
          acciones={
            <>
              {!conversation.isTest && (
                <Tooltip texto="Nuevo pedido">
                  {(d) => (
                    <button
                      type="button"
                      aria-label="Nuevo pedido"
                      aria-describedby={d}
                      onClick={() => abrirPedidos(null, false, true)}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-brand-text transition-colors hover:bg-brand-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2} aria-hidden />
                    </button>
                  )}
                </Tooltip>
              )}
              <MenuMasPanel acciones={accionesMenu} alcance={alcance} />
              {botonOcultar}
            </>
          }
          pestanas={[
            { id: "detalles", etiqueta: "Detalles", clasePanel: "min-h-0 flex-1 overflow-y-auto", contenido: detalles },
            {
              // La pestaña no se desplaza: cada vista de Pedidos lo hace por dentro,
              // y el detalle deja su cabecera y su pie (Total + acción) fijos.
              id: "pedidos", etiqueta: "Pedidos", clasePanel: "min-h-0 flex-1 overflow-hidden", alerta: hayBorrador(orders),
              contenido: (
                <PanelPedidos
                  key={contactId}
                  contactId={contactId}
                  conversationId={conversation.id}
                  pedidos={orders}
                  saldos={saldos}
                  cargado={ordersCargados}
                  onRecargar={() => loadOrders(true)}
                  moneda={moneda}
                  puedeCrear={!conversation.isTest}
                  solicitud={solicitud}
                  onPedidoAbierto={setPedidoAbierto}
                  onDetalleVisible={urlPedido.onDetalle}
                  onNavegacion={urlPedido.cancelar}
                />
              ),
            },
          ]}
        />
      ) : (
        <>
          {/* Sin PEDIDOS no hay pestañas: queda la cabecera simple. */}
          <header className="relative z-30 flex shrink-0 items-center justify-between border-b bg-background py-0.5 pl-4 pr-1.5 max-xl:bg-popover">
            <h3 className="kicker text-text-2">Detalles</h3>
            <div className="flex items-center">
              <MenuMasPanel acciones={accionesMenu} alcance={alcance} />
              {botonOcultar}
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{detalles}</div>
        </>
      )}

      {confirmingDelete && onDeleteConversation && (
        <DeleteConversationDialog
          contactName={conversation.contact.name}
          agenteIa={agenteIa}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={onDeleteConversation}
        />
      )}

      {puedePrivacidad && privacidad && (
        <DialogoPrivacidad
          contactId={contactId}
          onCerrar={() => setPrivacidad(false)}
        />
      )}
    </div>
  );
}
