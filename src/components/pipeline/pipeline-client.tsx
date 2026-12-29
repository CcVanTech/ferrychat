"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  MessageSquareText,
  Plus,
  Settings2,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import type { LossReason, PriorityValue, StageDto } from "@/lib/types";
import { DEFAULT_CURRENCY, formatMoneyCents, isCurrency } from "@/lib/money";
import { AvisoSaldosSinLeer, ChipDeuda } from "@/components/orders/saldo-a-la-vista";
import { useSaldosPorContacto } from "@/components/orders/use-saldos-por-contacto";
import type { SaldosPorContacto } from "@/lib/saldos-directorio";
import {
  ORIGEN_LABELS,
  hayFiltros,
  type FiltrosPipeline,
  type OrigenValue,
} from "@/lib/pipeline-filtros";
import {
  ESTADO_TABLERO_VACIO,
  ORDEN_POR_DEFECTO,
  TABLERO_LIMITE_MAX,
  consultaTablero,
  escribirEstadoTablero,
  fusionarPorId,
  guardarOrden,
  leerEstadoTablero,
  leerOrdenGuardado,
  leerVistaTablero,
  moverEnResumenes,
  totalesDeEtapa,
  type EstadoTablero,
  type OrdenPipeline,
  type ResumenEtapa,
} from "@/lib/pipeline-tablero";
import { tonoDeEtapa, type TonoEtapa } from "@/lib/pipeline-colores";
import { cn } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { useZonaNegocio } from "@/components/zona-negocio";
import { formatTime } from "@/components/inbox/helpers";
import { useDiferido } from "@/components/ui/skeleton";
import { EsqueletoPipeline } from "@/components/lista/esqueletos";
import { BarraListado } from "@/components/lista/barra-listado";
import { PopoverFiltros } from "@/components/ui/popover-filtros";
import { Tooltip } from "@/components/ui/tooltip";
import { PRIORITY_LABELS } from "@/server/leads/priority";
import { StageManager } from "./stage-manager";
import { LossReasonDialog } from "./loss-reason-dialog";
import { AmountDialog } from "./amount-dialog";
import { PriorityBadge } from "./priority-picker";
import { LeadDrawer } from "./lead-drawer";
import { FiltrosPipeline as ContenidoFiltrosPipeline } from "./filtros-pipeline";
import { MenuOrden } from "./menu-orden";
import { NuevoTratoDialog } from "./nuevo-trato-dialog";
import { Promociones } from "./promociones";
import { useEvents } from "@/components/use-events";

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

type Columna = {
  leads: BoardLead[];
  cursor: string | null;
  hayMas: boolean;
  cargandoMas?: boolean;
  errorMas?: boolean;
};

type RespuestaTablero = {
  currency?: string;
  orden?: OrdenPipeline;
  stages: StageDto[];
  resumenes: Record<string, ResumenEtapa>;
  paginas: Record<string, { leads: BoardLead[]; cursor: string | null; hayMas: boolean }>;
  totales: { total: number; filtrados: number };
};

type RespuestaPagina = {
  currency?: string;
  orden?: OrdenPipeline;
  etapa: string;
  leads: BoardLead[];
  cursor: string | null;
  hayMas: boolean;
};

type RespuestaResumen = {
  currency?: string;
  stages: StageDto[];
  resumenes: Record<string, ResumenEtapa>;
  totales: { total: number; filtrados: number };
};

function almacenLocal(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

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
  const saldos = useSaldosPorContacto(pedidos);
  const [inicializado, setInicializado] = useState(false);
  const [vista, setVista] = useState<VistaPipeline>("pipeline");
  const [estado, setEstado] = useState<EstadoTablero>(ESTADO_TABLERO_VACIO);
  const [orden, setOrden] = useState<OrdenPipeline>(ORDEN_POR_DEFECTO);
  const [stages, setStages] = useState<StageDto[]>([]);
  const [currency, setCurrency] = useState(currencyInicial ?? DEFAULT_CURRENCY);
  const [resumenes, setResumenes] = useState<Record<string, ResumenEtapa>>({});
  const [totales, setTotales] = useState<{ total: number; filtrados: number }>({ total: 0, filtrados: 0 });
  const [columnas, setColumnas] = useState<Record<string, Columna>>({});
  const [cargado, setCargado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const [errorCarga, setErrorCarga] = useState(false);
  const [movidos, setMovidos] = useState<Record<string, { stageId: string }>>({});
  const [avisosNuevo, setAvisosNuevo] = useState<Record<string, number>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [activeLead, setActiveLead] = useState<BoardLead | null>(null);
  const [managing, setManaging] = useState(false);
  const [creando, setCreando] = useState(false);
  const [pendingLoss, setPendingLoss] = useState<{
    leadId: string;
    stageId: string;
    name: string;
  } | null>(null);
  const [editandoMonto, setEditandoMonto] = useState<BoardLead | null>(null);
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [snapshotAbierto, setSnapshotAbierto] = useState<BoardLead | null>(null);
  const [drawerVisible, setDrawerVisible] = useState(false);

  const secuencia = useRef(0);
  const columnasRef = useRef(columnas);
  columnasRef.current = columnas;
  const resumenesRef = useRef(resumenes);
  resumenesRef.current = resumenes;
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  const ordenRef = useRef(orden);
  ordenRef.current = orden;
  const stagesRef = useRef(stages);
  stagesRef.current = stages;
  const currencyRef = useRef(currency);
  currencyRef.current = currency;
  const cargadoRef = useRef(cargado);
  cargadoRef.current = cargado;
  const abiertoIdRef = useRef(abiertoId);
  abiertoIdRef.current = abiertoId;
  const snapshotRef = useRef(snapshotAbierto);
  snapshotRef.current = snapshotAbierto;

  const retornoCajon = useRef<HTMLElement | null>(null);
  const tableroScrollRef = useRef<HTMLDivElement>(null);
  const cuerposRef = useRef<Record<string, HTMLDivElement | null>>({});
  const columnasElsRef = useRef<Record<string, HTMLElement | null>>({});
  const scrollRefs = useRef<Record<string, number>>({});
  const limiteCargadoRef = useRef(20);
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vivoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arrastrandoRef = useRef(false);

  const esqueletoVisible = useDiferido(!cargado && !errorCarga && vista === "pipeline");

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } })
  );

  function avisar(texto: string) {
    setAviso(texto);
    if (avisoTimer.current) clearTimeout(avisoTimer.current);
    avisoTimer.current = setTimeout(() => setAviso(null), 4500);
  }

  function buscarEnColumnas(
    cols: Record<string, Columna>,
    leadId: string
  ): { lead: BoardLead; stageId: string; indice: number } | null {
    for (const [stageId, col] of Object.entries(cols)) {
      const indice = col.leads.findIndex((l) => l.id === leadId);
      if (indice >= 0) return { lead: col.leads[indice]!, stageId, indice };
    }
    return null;
  }

  function encontrarLead(leadId: string): BoardLead | null {
    const encontrado = buscarEnColumnas(columnasRef.current, leadId);
    if (encontrado) return encontrado.lead;
    if (snapshotRef.current?.id === leadId) return snapshotRef.current;
    return null;
  }

  const cargarDesdeServidor = useCallback(
    async (opciones: {
      limpiarMovidos?: boolean;
      avisarNuevos?: boolean;
      limiteDinamico?: boolean;
    } = {}) => {
      const mia = ++secuencia.current;
      const est = estadoRef.current;
      const ord = ordenRef.current;
      setCargando(true);
      setErrorCarga(false);
      try {
        const cargadas = Math.max(
          0,
          ...Object.values(columnasRef.current).map((c) => c.leads.length)
        );
        if (!opciones.limiteDinamico) {
          limiteCargadoRef.current = 20;
        } else {
          limiteCargadoRef.current = Math.max(limiteCargadoRef.current, cargadas);
        }
        const limite = opciones.limiteDinamico
          ? Math.min(TABLERO_LIMITE_MAX, Math.max(20, limiteCargadoRef.current))
          : undefined;
        const res = await fetch(
          `/api/pipeline/board?${consultaTablero(est, ord, { limite })}`,
          { cache: "no-store" }
        );
        if (mia !== secuencia.current) return;
        if (!res.ok) throw new Error("respuesta");
        const data = (await res.json().catch(() => null)) as RespuestaTablero | null;
        if (mia !== secuencia.current) return;
        if (
          !data ||
          !Array.isArray(data.stages) ||
          !data.resumenes ||
          !data.paginas ||
          !data.totales
        ) {
          throw new Error("forma");
        }
        if (isCurrency(data.currency)) setCurrency(data.currency);

        const avisos: Record<string, number> = {};
        if (opciones.avisarNuevos) {
          for (const s of data.stages) {
            const previos = new Set(
              (columnasRef.current[s.id]?.leads ?? []).map((l) => l.id)
            );
            const nuevos = (data.paginas[s.id]?.leads ?? []).filter(
              (l) => !previos.has(l.id)
            );
            const scroll = scrollRefs.current[s.id] ?? 0;
            if (previos.size > 0 && nuevos.length > 0 && scroll > 8) {
              avisos[s.id] = nuevos.length;
            }
          }
        }

        setStages(data.stages);
        setResumenes(data.resumenes);
        setTotales(data.totales);
        setColumnas(() => {
          const next: Record<string, Columna> = {};
          for (const s of data.stages) {
            const pagina = data.paginas[s.id];
            next[s.id] = {
              leads: pagina?.leads ?? [],
              cursor: pagina?.cursor ?? null,
              hayMas: pagina?.hayMas ?? false,
              cargandoMas: false,
              errorMas: false,
            };
          }
          return next;
        });
        if (opciones.limpiarMovidos) {
          setMovidos({});
          setAvisosNuevo({});
        } else if (Object.keys(avisos).length > 0) {
          setAvisosNuevo((prev) => ({ ...prev, ...avisos }));
        }
        setCargando(false);
        setBloqueado(false);
        setCargado(true);
        setErrorCarga(false);
      } catch (err) {
        if (mia !== secuencia.current) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCargando(false);
        setBloqueado(false);
        if (!cargadoRef.current) {
          setErrorCarga(true);
          setCargado(true);
        } else {
          avisar("No se pudo actualizar el tablero.");
        }
      }
    },
    []
  );

  const reconciliarResumenes = useCallback(async () => {
    const est = estadoRef.current;
    const ord = ordenRef.current;
    const res = await fetch(
      `/api/pipeline/board?${consultaTablero(est, ord, { soloResumen: true })}`,
      { cache: "no-store" }
    ).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json().catch(() => null)) as RespuestaResumen | null;
    if (!data?.resumenes || !data.totales) return;
    if (isCurrency(data.currency)) setCurrency(data.currency);
    if (Array.isArray(data.stages)) setStages(data.stages);
    setResumenes(data.resumenes);
    setTotales(data.totales);
  }, []);

  const programarVivo = useCallback(
    (avisarNuevos: boolean) => {
      if (vivoTimer.current) clearTimeout(vivoTimer.current);
      const ejecutar = () => {
        if (arrastrandoRef.current) {
          vivoTimer.current = setTimeout(ejecutar, 400);
          return;
        }
        vivoTimer.current = null;
        void cargarDesdeServidor({
          limpiarMovidos: false,
          avisarNuevos,
          limiteDinamico: true,
        });
      };
      vivoTimer.current = setTimeout(ejecutar, 300);
    },
    [cargarDesdeServidor]
  );

  // Montaje: estado inicial desde la URL y el orden recordado por navegador.
  useEffect(() => {
    setEstado(leerEstadoTablero(window.location.search));
    setOrden(leerOrdenGuardado(almacenLocal()));
    setVista(leerVistaTablero(window.location.search));
    setInicializado(true);
  }, []);

  // Búsqueda, filtros y orden disparan una carga nueva (descartando respuestas viejas).
  useEffect(() => {
    if (!inicializado) return;
    setBloqueado(true);
    void cargarDesdeServidor({ limpiarMovidos: true });
  }, [inicializado, estado, orden, cargarDesdeServidor]);

  // La búsqueda y los filtros viven en la URL; `vista=promociones` se conserva.
  useEffect(() => {
    if (!inicializado) return;
    const url = new URL(window.location.href);
    url.search = escribirEstadoTablero(url.search, estado);
    window.history.replaceState(window.history.state, "", url);
  }, [estado, inicializado]);

  useEffect(() => {
    if (!inicializado) return;
    const alVolver = () => {
      setEstado(leerEstadoTablero(window.location.search));
      setVista(leerVistaTablero(window.location.search));
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [inicializado]);

  // Restaura el desplazamiento de cada columna tras refrescar (sin saltos).
  useLayoutEffect(() => {
    for (const s of stagesRef.current) {
      const cuerpo = cuerposRef.current[s.id];
      if (cuerpo && scrollRefs.current[s.id] !== undefined) {
        cuerpo.scrollTop = scrollRefs.current[s.id]!;
      }
    }
  }, [columnas, stages]);

  const abierto = abiertoId
    ? (encontrarLead(abiertoId) ?? snapshotAbierto)
    : null;
  const etapaAbierta = abierto?.stageId ?? null;

  // Al abrir o ensanchar el cajón, la columna del trato queda a la vista.
  useEffect(() => {
    if (!drawerVisible || !abiertoId || !etapaAbierta) return;
    let raf = 0;
    const asegurar = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const cont = tableroScrollRef.current;
        const col = columnasElsRef.current[etapaAbierta];
        if (!cont || !col) return;
        const cr = cont.getBoundingClientRect();
        const r = col.getBoundingClientRect();
        if (r.right > cr.right - 8) {
          cont.scrollLeft += r.right - cr.right + 12;
        } else if (r.left < cr.left + 8) {
          cont.scrollLeft -= cr.left - r.left + 12;
        }
      });
    };
    asegurar();
    window.addEventListener("resize", asegurar);
    const observador = new MutationObserver(asegurar);
    observador.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style"],
    });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", asegurar);
      observador.disconnect();
    };
  }, [drawerVisible, abiertoId, etapaAbierta]);

  useEffect(
    () => () => {
      if (avisoTimer.current) clearTimeout(avisoTimer.current);
      if (vivoTimer.current) clearTimeout(vivoTimer.current);
    },
    []
  );

  /* ---------- En vivo (SSE) ---------- */

  const quitarTratos = useCallback(
    (criterio: (lead: BoardLead) => boolean, mensaje: string) => {
      const afectados: string[] = [];
      for (const col of Object.values(columnasRef.current)) {
        for (const l of col.leads) if (criterio(l)) afectados.push(l.id);
      }
      setColumnas((prev) => {
        const next: Record<string, Columna> = {};
        for (const [id, col] of Object.entries(prev)) {
          const restantes = col.leads.filter((l) => !criterio(l));
          next[id] = restantes.length === col.leads.length ? col : { ...col, leads: restantes };
        }
        return next;
      });
      const abiertoActual = abiertoIdRef.current;
      const snapshot = snapshotRef.current;
      if (
        abiertoActual &&
        (afectados.includes(abiertoActual) ||
          (snapshot && criterio(snapshot)))
      ) {
        setDrawerVisible(false);
      }
      if (mensaje) avisar(mensaje);
      setTimeout(() => void reconciliarResumenes(), 0);
    },
    [reconciliarResumenes]
  );

  useEvents(
    {
      onPipelineUpdated: (data) => {
        if (!data || typeof data.leadId !== "string") return;
        if (data.motivo === "retirado") {
          quitarTratos(
            (l) =>
              l.id === data.leadId ||
              (typeof data.contactId === "string" && l.contact.id === data.contactId),
            "Trato retirado del tablero."
          );
          return;
        }
        programarVivo(true);
      },
      onConversationDeleted: (data) => {
        if (!data || typeof data.contactId !== "string") return;
        if (data.contactDeleted) {
          quitarTratos(
            (l) => l.contact.id === data.contactId,
            "Se eliminó el contacto; sus tratos salieron del tablero."
          );
        } else {
          setColumnas((prev) => {
            const next: Record<string, Columna> = {};
            for (const [id, col] of Object.entries(prev)) {
              next[id] = {
                ...col,
                leads: col.leads.map((l) =>
                  l.contact.id === data.contactId &&
                  l.conversationId === data.conversationId
                    ? { ...l, conversationId: null }
                    : l
                ),
              };
            }
            return next;
          });
          if (
            snapshotRef.current?.contact.id === data.contactId &&
            snapshotRef.current.conversationId === data.conversationId
          ) {
            setSnapshotAbierto((snap) => (snap ? { ...snap, conversationId: null } : snap));
          }
        }
      },
      onReconnect: () => programarVivo(false),
    },
    inicializado && vista === "pipeline"
  );

  /* ---------- Carga por columna ---------- */

  async function cargarMas(stageId: string) {
    const col = columnasRef.current[stageId];
    if (!col || !col.hayMas || col.cargandoMas) return;
    const mia = secuencia.current;
    setColumnas((prev) => ({
      ...prev,
      [stageId]: { ...prev[stageId]!, cargandoMas: true, errorMas: false },
    }));
    try {
      const res = await fetch(
        `/api/pipeline/board?${consultaTablero(estadoRef.current, ordenRef.current, {
          etapa: stageId,
          cursor: col.cursor,
        })}`,
        { cache: "no-store" }
      );
      if (mia !== secuencia.current) return;
      if (!res.ok) throw new Error("respuesta");
      const data = (await res.json().catch(() => null)) as RespuestaPagina | null;
      if (!data || !Array.isArray(data.leads)) throw new Error("forma");
      limiteCargadoRef.current = Math.max(
        limiteCargadoRef.current,
        (columnasRef.current[stageId]?.leads.length ?? 0) + data.leads.length
      );
      setColumnas((prev) => {
        const actual = prev[stageId];
        if (!actual) return prev;
        return {
          ...prev,
          [stageId]: {
            ...actual,
            leads: fusionarPorId(actual.leads, data.leads),
            cursor: data.cursor,
            hayMas: data.hayMas,
            cargandoMas: false,
            errorMas: false,
          },
        };
      });
    } catch {
      setColumnas((prev) =>
        prev[stageId]
          ? { ...prev, [stageId]: { ...prev[stageId]!, cargandoMas: false, errorMas: true } }
          : prev
      );
    }
  }

  /* ---------- Orden y filtros ---------- */

  function actualizarEstado(siguiente: EstadoTablero) {
    setMovidos({});
    setAvisosNuevo({});
    setEstado(siguiente);
  }

  function limpiarTodo() {
    actualizarEstado({ ...ESTADO_TABLERO_VACIO });
  }

  function cambiarOrden(siguiente: OrdenPipeline) {
    if (siguiente === orden) return;
    setMovidos({});
    setAvisosNuevo({});
    setOrden(siguiente);
    guardarOrden(almacenLocal(), siguiente);
  }

  function cambiarVista(siguiente: VistaPipeline) {
    if (siguiente === "promociones" && !pedidos) return;
    setVista(siguiente);
    const url = new URL(window.location.href);
    if (siguiente === "promociones") url.searchParams.set("vista", "promociones");
    else url.searchParams.delete("vista");
    window.history.replaceState(window.history.state, "", url);
  }

  /* ---------- Mover tarjetas ---------- */

  function onDragStart(event: DragStartEvent) {
    arrastrandoRef.current = true;
    setActiveLead(encontrarLead(String(event.active.id)));
  }

  async function moverLead(
    leadId: string,
    overStage: string,
    loss?: { reason: LossReason; note: string }
  ) {
    const encontrado = buscarEnColumnas(columnasRef.current, leadId);
    const lead = encontrado?.lead ?? (snapshotRef.current?.id === leadId ? snapshotRef.current : null);
    if (!lead || lead.stageId === overStage) return;
    const desde = lead.stageId;
    const indiceOrigen = encontrado?.indice ?? 0;
    const resAntes = resumenesRef.current;
    const posicion = resAntes[overStage]?.cantidad ?? columnasRef.current[overStage]?.leads.length ?? 0;
    const movido: BoardLead = { ...lead, stageId: overStage, position: posicion };

    setColumnas((prev) => {
      const next: Record<string, Columna> = {};
      for (const [id, col] of Object.entries(prev)) {
        next[id] = { ...col, leads: col.leads.filter((l) => l.id !== leadId) };
      }
      const destino = next[overStage] ?? { leads: [], cursor: null, hayMas: false };
      next[overStage] = {
        ...destino,
        leads: [movido, ...destino.leads.filter((l) => l.id !== leadId)],
      };
      return next;
    });
    setResumenes((prev) => moverEnResumenes(prev, lead, desde, overStage, currencyRef.current));
    setMovidos((prev) => ({ ...prev, [leadId]: { stageId: overStage } }));
    if (snapshotRef.current?.id === leadId) {
      setSnapshotAbierto((snap) => (snap ? { ...snap, stageId: overStage, position: posicion } : snap));
    }

    try {
      const res = await fetch(`/api/pipeline/leads/${leadId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stageId: overStage,
          position: posicion,
          ...(loss
            ? { lossReason: loss.reason, ...(loss.note ? { lossNote: loss.note } : {}) }
            : {}),
        }),
      });
      if (!res.ok) throw new Error("mover");
      await reconciliarResumenes();
    } catch {
      setColumnas((prev) => {
        const next: Record<string, Columna> = {};
        for (const [id, col] of Object.entries(prev)) {
          next[id] = { ...col, leads: col.leads.filter((l) => l.id !== leadId) };
        }
        const origen = next[desde] ?? { leads: [], cursor: null, hayMas: false };
        const leads = [...origen.leads];
        leads.splice(Math.min(indiceOrigen, leads.length), 0, lead);
        next[desde] = { ...origen, leads };
        return next;
      });
      setResumenes(resAntes);
      setMovidos((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
      if (snapshotRef.current?.id === leadId) {
        setSnapshotAbierto((snap) => (snap ? { ...snap, stageId: desde, position: lead.position } : snap));
      }
      avisar("No se pudo mover el trato; volvió a su etapa.");
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    arrastrandoRef.current = false;
    setActiveLead(null);
    const leadId = String(event.active.id);
    const overStage = event.over ? String(event.over.id) : null;
    if (!overStage) return;
    const lead = encontrarLead(leadId);
    if (!lead || lead.stageId === overStage) return;
    const destino = stagesRef.current.find((s) => s.id === overStage);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId: overStage, name: lead.contact.name });
      return;
    }
    await moverLead(leadId, overStage);
  }

  function moverDesdeCajon(leadId: string, stageId: string) {
    const lead = encontrarLead(leadId);
    if (!lead || lead.stageId === stageId) return;
    const destino = stagesRef.current.find((s) => s.id === stageId);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId, name: lead.contact.name });
      return;
    }
    void moverLead(leadId, stageId);
  }

  async function guardarMonto(leadId: string, cents: number | null) {
    const lead = encontrarLead(leadId);
    if (!lead) return;
    const monedaLead = cents === null ? null : currencyRef.current;
    const antes = { amountCents: lead.amountCents, currency: lead.currency };
    const resAntes = resumenesRef.current;
    const delta = (l: { amountCents: number | null; currency: string | null }) =>
      totalesDeEtapa([l], currencyRef.current);
    const aplicar = (
      r: ResumenEtapa | undefined,
      viejo: { amountCents: number | null; currency: string | null },
      nuevo: { amountCents: number | null; currency: string | null }
    ): ResumenEtapa | undefined => {
      if (!r) return r;
      const a = delta(viejo);
      const b = delta(nuevo);
      return {
        ...r,
        totalCents: r.totalCents - a.totalCents + b.totalCents,
        sinMonto: Math.max(0, r.sinMonto - a.sinMonto + b.sinMonto),
        otraMoneda: Math.max(0, r.otraMoneda - a.otraMoneda + b.otraMoneda),
      };
    };
    const cambiarLead = (
      cols: Record<string, Columna>,
      patch: Partial<BoardLead>
    ): Record<string, Columna> => {
      const next: Record<string, Columna> = {};
      for (const [id, col] of Object.entries(cols)) {
        next[id] = {
          ...col,
          leads: col.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
        };
      }
      return next;
    };

    setColumnas((prev) => cambiarLead(prev, { amountCents: cents, currency: monedaLead }));
    setResumenes((prev) => ({
      ...prev,
      [lead.stageId]: aplicar(prev[lead.stageId], antes, { amountCents: cents, currency: monedaLead })!,
    }));
    if (snapshotRef.current?.id === leadId) {
      setSnapshotAbierto((snap) =>
        snap ? { ...snap, amountCents: cents, currency: monedaLead } : snap
      );
    }
    try {
      const res = await fetch(`/api/pipeline/leads/${leadId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountCents: cents }),
      });
      if (!res.ok) throw new Error("monto");
      void cargarDesdeServidor({ limpiarMovidos: false, limiteDinamico: true });
    } catch {
      setColumnas((prev) => cambiarLead(prev, antes));
      setResumenes(resAntes);
      if (snapshotRef.current?.id === leadId) {
        setSnapshotAbierto((snap) => (snap ? { ...snap, ...antes } : snap));
      }
      avisar("No se pudo guardar el monto.");
    }
  }

  async function guardarPrioridad(leadId: string, priority: PriorityValue | null) {
    const lead = encontrarLead(leadId);
    if (!lead) return;
    const anterior = lead.priority;
    const cambiarLead = (
      cols: Record<string, Columna>,
      patch: Partial<BoardLead>
    ): Record<string, Columna> => {
      const next: Record<string, Columna> = {};
      for (const [id, col] of Object.entries(cols)) {
        next[id] = {
          ...col,
          leads: col.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
        };
      }
      return next;
    };
    setColumnas((prev) => cambiarLead(prev, { priority }));
    if (snapshotRef.current?.id === leadId) {
      setSnapshotAbierto((snap) => (snap ? { ...snap, priority } : snap));
    }
    try {
      const res = await fetch(`/api/pipeline/leads/${leadId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ priority }),
      });
      if (!res.ok) throw new Error("prioridad");
      void cargarDesdeServidor({ limpiarMovidos: false, limiteDinamico: true });
    } catch {
      setColumnas((prev) => cambiarLead(prev, { priority: anterior }));
      if (snapshotRef.current?.id === leadId) {
        setSnapshotAbierto((snap) => (snap ? { ...snap, priority: anterior } : snap));
      }
      avisar("No se pudo guardar la prioridad.");
    }
  }

  function abrirTrato(lead: BoardLead, disparador?: HTMLElement | null) {
    retornoCajon.current = disparador ?? (document.activeElement as HTMLElement | null);
    setSnapshotAbierto(lead);
    setAbiertoId(lead.id);
    setDrawerVisible(true);
  }

  /* ---------- Derivados de pantalla ---------- */

  const filtrosActivos = hayFiltros(estado.filtros);
  const chips: Array<{ clave: string; texto: string; quitar: () => void }> = [];
  for (const p of estado.filtros.prioridades) {
    chips.push({
      clave: `prio-${p}`,
      texto: `Prioridad: ${PRIORITY_LABELS[p]}`,
      quitar: () =>
        actualizarEstado({
          ...estado,
          filtros: {
            ...estado.filtros,
            prioridades: estado.filtros.prioridades.filter((x) => x !== p),
          },
        }),
    });
  }
  if (estado.filtros.sinPrioridad) {
    chips.push({
      clave: "sin-prio",
      texto: "Sin prioridad",
      quitar: () =>
        actualizarEstado({ ...estado, filtros: { ...estado.filtros, sinPrioridad: false } }),
    });
  }
  for (const o of estado.filtros.origenes) {
    chips.push({
      clave: `origen-${o}`,
      texto: `Origen: ${ORIGEN_LABELS[o]}`,
      quitar: () =>
        actualizarEstado({
          ...estado,
          filtros: {
            ...estado.filtros,
            origenes: estado.filtros.origenes.filter((x) => x !== o),
          },
        }),
    });
  }
  if (estado.filtros.sinOrigen) {
    chips.push({
      clave: "sin-origen",
      texto: "Sin origen",
      quitar: () =>
        actualizarEstado({ ...estado, filtros: { ...estado.filtros, sinOrigen: false } }),
    });
  }

  const header = (
    <header className="flex flex-none flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6 sm:py-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[17px] font-bold tracking-tight">Pipeline</h2>
        {pedidos && (
          <div role="group" aria-label="Secciones de Pipeline" className="flex items-center gap-1">
            <button
              type="button"
              aria-pressed={vista === "pipeline"}
              onClick={() => cambiarVista("pipeline")}
              className={cn(
                "h-9 max-sm:h-11 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                vista === "pipeline" ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent"
              )}
            >
              Tablero
            </button>
            <button
              type="button"
              aria-pressed={vista === "promociones"}
              onClick={() => cambiarVista("promociones")}
              className={cn(
                "h-9 max-sm:h-11 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                vista === "promociones" ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent"
              )}
            >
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
  );

  if (!inicializado) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {header}
        <div className="min-h-0 flex-1">
          <EsqueletoPipeline texto="Cargando pipeline…" />
        </div>
      </div>
    );
  }

  return (
    <SaldosDeTarjetas.Provider value={saldos.porContacto}>
    <div className="flex h-full min-h-0 flex-col">
      {header}
      {saldos.error && vista === "pipeline" && <AvisoSaldosSinLeer onReintentar={saldos.recargar} />}

      {vista === "promociones" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <Promociones
            currency={currency}
            puedeAdministrar={puedeAdministrarPromos}
            puedeAnalizarCostos={puedeAnalizarCostosPromos}
          />
        </div>
      ) : (
        <>
          {!cargado && !errorCarga ? (
            <div className="min-h-0 flex-1">
              {esqueletoVisible ? <EsqueletoPipeline texto="Cargando pipeline…" /> : null}
            </div>
          ) : errorCarga && !cargado ? (
            <div className="flex min-h-0 flex-1 items-center justify-center p-6">
              <div className="max-w-sm rounded-xl border border-danger-soft bg-danger-tint p-4 text-center text-sm text-danger-text">
                <p role="alert">No se pudo cargar el pipeline.</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => void cargarDesdeServidor({ limpiarMovidos: true })}
                >
                  Reintentar
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="barra-contactos relative flex-none border-b bg-background px-4 pb-2 pt-3 sm:px-6 sm:pt-4">
                <BarraListado
                  variante="contenedor"
                  buscadorLibre
                  placeholder="Buscar por nombre o teléfono…"
                  ariaLabel="Buscar trato"
                  valor={estado.q}
                  onCambio={(texto) =>
                    actualizarEstado({ ...estado, q: texto })
                  }
                  conteo={{
                    visibles: totales.filtrados,
                    total: totales.total,
                    sinDatos: !cargado && !errorCarga,
                  }}
                  filaEstrecha={
                    <>
                      <PopoverFiltros
                        activos={chips.length}
                        etiqueta="Filtros"
                        pie={
                          <>
                            <span>
                              {totales.filtrados} de {totales.total} tratos
                            </span>
                            {(filtrosActivos || estado.q) && (
                              <button
                                type="button"
                                onClick={limpiarTodo}
                                className="rounded px-1.5 py-0.5 font-semibold text-brand-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                Quitar filtros
                              </button>
                            )}
                          </>
                        }
                      >
                        <ContenidoFiltrosPipeline
                          filtros={estado.filtros}
                          onCambio={(filtros: FiltrosPipeline) =>
                            actualizarEstado({ ...estado, filtros })
                          }
                        />
                      </PopoverFiltros>
                      <MenuOrden orden={orden} onCambio={cambiarOrden} />
                    </>
                  }
                />
                {chips.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {chips.map((chip) => (
                      <span
                        key={chip.clave}
                        className="inline-flex h-8 max-w-full items-center gap-1 rounded-full border border-primary bg-brand-tint pl-2.5 pr-1 text-[12px] font-semibold text-brand-ink"
                      >
                        <span className="truncate">{chip.texto}</span>
                        <Tooltip texto="Quitar filtro">
                          {(descrito) => (
                            <button
                              type="button"
                              aria-label={`Quitar filtro ${chip.texto}`}
                              aria-describedby={descrito}
                              onClick={chip.quitar}
                              className="grid h-6 w-6 shrink-0 place-items-center rounded-full hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <X className="h-3 w-3" aria-hidden />
                            </button>
                          )}
                        </Tooltip>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={limpiarTodo}
                      className="inline-flex h-8 items-center rounded-md px-2 text-[12.5px] font-bold text-brand-ink underline underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Limpiar
                    </button>
                  </div>
                )}
              </div>

              <div
                ref={tableroScrollRef}
                aria-busy={cargando || undefined}
                className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto p-3 sm:snap-none sm:p-4"
              >
                <DndContext
                  sensors={sensors}
                  onDragStart={onDragStart}
                  onDragEnd={(e) => void onDragEnd(e)}
                >
                  <div
                    inert={bloqueado ? true : undefined}
                    className={cn(
                      "flex h-full min-h-0 w-full gap-3",
                      cargando && "opacity-60"
                    )}
                  >
                    {stages.map((stage) => (
                      <StageColumn
                        key={stage.id}
                        stage={stage}
                        tono={tonoDeEtapa(stage, stage.position)}
                        currency={currency}
                        filtrosActivos={filtrosActivos}
                        resumen={resumenes[stage.id]}
                        columna={columnas[stage.id]}
                        movidos={movidos}
                        avisoNuevo={avisosNuevo[stage.id] ?? 0}
                        onDescartarAviso={() =>
                          setAvisosNuevo((prev) => {
                            const next = { ...prev };
                            delete next[stage.id];
                            return next;
                          })
                        }
                        onScroll={(scrollTop) => {
                          scrollRefs.current[stage.id] = scrollTop;
                          if (scrollTop <= 8 && avisosNuevo[stage.id]) {
                            setAvisosNuevo((prev) => {
                              const next = { ...prev };
                              delete next[stage.id];
                              return next;
                            });
                          }
                        }}
                        cuerpoRef={(el) => {
                          cuerposRef.current[stage.id] = el;
                        }}
                        columnaRef={(el) => {
                          columnasElsRef.current[stage.id] = el;
                        }}
                        onEditAmount={setEditandoMonto}
                        onOpen={abrirTrato}
                        onLoadMore={() => void cargarMas(stage.id)}
                      />
                    ))}
                  </div>
                  <DragOverlay>
                    {activeLead ? (
                      <LeadCard lead={activeLead} currency={currency} overlay />
                    ) : null}
                  </DragOverlay>
                </DndContext>
              </div>

              {managing && (
                <StageManager
                  stages={stages}
                  onClose={() => setManaging(false)}
                  onChanged={() => void cargarDesdeServidor({ limpiarMovidos: true })}
                />
              )}

              {creando && (
                <NuevoTratoDialog
                  stages={stages}
                  currency={currency}
                  onCerrar={() => setCreando(false)}
                  onCreado={() => {
                    setCreando(false);
                    void cargarDesdeServidor({ limpiarMovidos: true });
                  }}
                />
              )}

              {abierto && (
                <LeadDrawer
                  key={abierto.id}
                  abierto={drawerVisible}
                  onSalida={() => {
                    setAbiertoId(null);
                    setSnapshotAbierto(null);
                  }}
                  lead={abierto}
                  stages={stages}
                  currency={currency}
                  retorno={retornoCajon}
                  onClose={() => setDrawerVisible(false)}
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
        </>
      )}

      {aviso && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-[75] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border bg-popover px-4 py-2 text-center text-[13px] font-medium shadow-pop"
        >
          {aviso}
        </div>
      )}
    </div>
    </SaldosDeTarjetas.Provider>
  );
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
  currency,
  filtrosActivos,
  resumen,
  columna,
  movidos,
  avisoNuevo,
  onDescartarAviso,
  onScroll,
  cuerpoRef,
  columnaRef,
  onEditAmount,
  onOpen,
  onLoadMore,
}: {
  stage: StageDto;
  tono: TonoEtapa;
  currency: string;
  filtrosActivos: boolean;
  resumen: ResumenEtapa | undefined;
  columna: Columna | undefined;
  movidos: Record<string, { stageId: string }>;
  avisoNuevo: number;
  onDescartarAviso: () => void;
  onScroll: (scrollTop: number) => void;
  cuerpoRef: (el: HTMLDivElement | null) => void;
  columnaRef: (el: HTMLElement | null) => void;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead, disparador?: HTMLElement | null) => void;
  onLoadMore: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const cuerpoLocalRef = useRef<HTMLDivElement | null>(null);
  const leads = columna?.leads ?? [];
  const fijados = leads.filter((l) => movidos[l.id]?.stageId === stage.id);
  const resto = leads.filter(
    (l) => !movidos[l.id] || movidos[l.id]?.stageId === stage.id
  );
  const visibles = [...fijados, ...resto.filter((l) => !fijados.includes(l))];
  const cantidad = resumen?.cantidad ?? 0;
  const filtrados = resumen?.filtrados ?? 0;
  const hayMas = columna?.hayMas ?? false;
  const cargandoMas = columna?.cargandoMas ?? false;
  const errorMas = columna?.errorMas ?? false;

  return (
    <section
      ref={(el) => {
        setNodeRef(el);
        columnaRef(el);
      }}
      data-columna={stage.id}
      aria-label={`Columna ${stage.name}`}
      className={cn(
        "relative flex h-full min-h-0 min-w-[240px] flex-1 basis-0 snap-start flex-col overflow-hidden rounded-lg border border-border-strong bg-subtle transition-[box-shadow,border-color] motion-reduce:transition-none",
        isOver && "border-brand ring-[3px] ring-brand-soft"
      )}
    >
      {/* 089 — la franja da el color de la columna: deriva del tipo de etapa y
          de su posición, sin columna nueva en la base. */}
      <div aria-hidden className={cn("h-1 shrink-0", TONO_STRIP[tono])} />
      <div className="flex flex-none items-center justify-between gap-2 px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] font-bold tracking-tight">
          {stage.kind === "won" && <Trophy className="h-3.5 w-3.5 shrink-0 text-primary" />}
          {stage.kind === "lost" && (
            <XCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{stage.name}</span>
        </span>
        {/* Con filtros, «filtrados de total»: el contador no esconde que la
            etapa sí tiene tratos, solo que el filtro no los muestra. */}
        <span
          data-contador-etapa
          className="shrink-0 rounded-full border border-border-strong bg-background px-2 py-0.5 font-mono text-[11px] text-text-3"
        >
          {filtrosActivos ? `${filtrados} de ${cantidad}` : resumen ? cantidad : "—"}
        </span>
      </div>

      {avisoNuevo > 0 && (
        <button
          type="button"
          onClick={() => {
            if (cuerpoLocalRef.current) cuerpoLocalRef.current.scrollTop = 0;
            onDescartarAviso();
          }}
          className="absolute left-1/2 top-11 z-20 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-primary bg-brand-tint px-2.5 py-1 text-[11.5px] font-semibold text-brand-ink shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {avisoNuevo} {avisoNuevo === 1 ? "trato nuevo" : "tratos nuevos"} ↑
        </button>
      )}

      <div
        ref={(el) => {
          cuerpoLocalRef.current = el;
          cuerpoRef(el);
        }}
        data-cuerpo-columna
        onScroll={(e) => onScroll(e.currentTarget.scrollTop)}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2"
      >
        {visibles.length === 0 && filtrosActivos && (
          <p className="px-1 py-3 text-center text-[11.5px] text-muted-foreground">
            Sin coincidencias en esta columna
          </p>
        )}
        {visibles.map((lead) => (
          <DraggableLead
            key={lead.id}
            lead={lead}
            currency={currency}
            movido={Boolean(movidos[lead.id])}
            onEditAmount={onEditAmount}
            onOpen={onOpen}
          />
        ))}
        {cargandoMas && (
          <p role="status" className="py-1 text-center text-[11.5px] text-text-3">
            Cargando más…
          </p>
        )}
        {errorMas && (
          <div className="flex items-center justify-center gap-2 py-1 text-[11.5px] text-danger-text">
            <span>No se pudo cargar.</span>
            <button
              type="button"
              onClick={onLoadMore}
              className="rounded px-1.5 py-0.5 font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Reintentar
            </button>
          </div>
        )}
        {hayMas && !cargandoMas && !errorMas && (
          <button
            type="button"
            onClick={onLoadMore}
            className="h-8 w-full rounded-md border border-border-strong bg-background text-[12px] font-semibold text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cargar más
          </button>
        )}
        {!hayMas && leads.length > 0 && !cargandoMas && (
          <p className="py-1 text-center text-[11.5px] text-text-3">
            Fin de la columna
          </p>
        )}
      </div>

      <StageFooter
        resumen={resumen}
        currency={currency}
        filtrosActivos={filtrosActivos}
      />
    </section>
  );
}

/** Cuánto dinero hay en esta etapa, y qué quedó fuera de la cuenta. */
function StageFooter({
  resumen,
  currency,
  filtrosActivos,
}: {
  resumen: ResumenEtapa | undefined;
  currency: string;
  filtrosActivos: boolean;
}) {
  if (!resumen) {
    return (
      <div className="flex-none border-t px-3 py-2 text-[11px] text-muted-foreground">
        Sin datos
      </div>
    );
  }
  const { cantidad, filtrados, totalCents, sinMonto, otraMoneda } = resumen;
  const conMonto = filtrados - sinMonto - otraMoneda;
  const ocultos = cantidad - filtrados;

  return (
    <div className="flex-none border-t px-3 py-2 text-[11px]">
      {filtrosActivos && filtrados === 0 ? (
        <p className="text-muted-foreground">
          Sin coincidencias · {ocultos} {ocultos === 1 ? "oculto" : "ocultos"} por el filtro
        </p>
      ) : conMonto === 0 ? (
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
      {filtrosActivos && ocultos > 0 && filtrados > 0 && (
        <p className="mt-0.5 text-muted-foreground">
          {ocultos} {ocultos === 1 ? "oculto" : "ocultos"} por el filtro
        </p>
      )}
      {otraMoneda > 0 && (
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
  movido,
  onEditAmount,
  onOpen,
}: {
  lead: BoardLead;
  currency: string;
  movido: boolean;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead, disparador?: HTMLElement | null) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-trato-id={lead.id}
      // Abrir y arrastrar conviven porque el sensor solo activa el arrastre a
      // los 6 px (ratón) o tras pulsación sostenida (dedo, sin bloquear el scroll).
      onClick={(e) => onOpen(lead, e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(lead, e.currentTarget);
        }
      }}
      aria-label={`Abrir el trato de ${lead.contact.name}`}
      className={cn("select-none", isDragging && "opacity-40")}
    >
      <LeadCard
        lead={lead}
        currency={currency}
        movido={movido}
        onEditAmount={onEditAmount}
      />
    </div>
  );
}

/** 134 — Saldo por contacto para las tarjetas, sin pasarlo columna a columna. */
const SaldosDeTarjetas = createContext<SaldosPorContacto>({});

function LeadCard({
  lead,
  currency,
  overlay = false,
  movido = false,
  onEditAmount,
}: {
  lead: BoardLead;
  currency: string;
  overlay?: boolean;
  movido?: boolean;
  onEditAmount?: (lead: BoardLead) => void;
}) {
  const zona = useZonaNegocio();
  const deuda = useContext(SaldosDeTarjetas)[lead.contact.id];
  return (
    <div
      className={cn(
        "flex h-[84px] cursor-grab flex-col justify-between rounded-md border border-border-strong bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md motion-reduce:transition-none",
        overlay && "rotate-2 shadow-pop"
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <ContactAvatar name={lead.contact.name} seed={lead.contact.id} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex h-[18px] min-w-0 items-center gap-1">
            <p className="min-w-0 truncate text-[13px] font-semibold leading-[18px]">{lead.contact.name}</p>
            {lead.priority && (
              <span className="flex h-[18px] shrink-0 items-center">
                <PriorityBadge value={lead.priority} />
              </span>
            )}
          </div>
          <p className="truncate text-[11px] leading-4 text-muted-foreground">
            {lead.lastActivityAt
              ? `Actividad: ${formatTime(lead.lastActivityAt, { zona })}`
              : "Sin actividad"}
          </p>
        </div>
        {lead.conversationId && (
          <Tooltip texto="Abrir conversación">
            {(descrito) => (
              <Link
                href={`/inbox?contact=${lead.contact.id}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Abrir conversación con ${lead.contact.name}`}
                aria-describedby={descrito}
                className="grid h-7 w-7 shrink-0 place-items-center rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageSquareText className="h-4 w-4" aria-hidden />
              </Link>
            )}
          </Tooltip>
        )}
      </div>
      <div className="flex h-5 min-w-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1">
          <ChipDeuda pedidos={deuda} />
          {movido && (
            <span className="truncate rounded-full border border-brand bg-brand-tint px-1.5 py-0.5 text-[10px] font-semibold leading-none text-brand-ink">
              Movido ahora
            </span>
          )}
        </span>
        {!overlay && onEditAmount ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onEditAmount(lead);
            }}
            aria-label={`Editar el monto del trato de ${lead.contact.name}`}
            className={cn(
              "min-w-0 truncate rounded px-1 py-0.5 text-right text-xs tabular-nums hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              lead.amountCents === null
                ? "text-text-3"
                : "font-semibold text-foreground"
            )}
          >
            {lead.amountCents === null
              ? "+ monto"
              : formatMoneyCents(lead.amountCents, lead.currency ?? currency)}
          </button>
        ) : lead.amountCents !== null ? (
          <span className="min-w-0 truncate text-right text-xs font-semibold tabular-nums">
            {formatMoneyCents(lead.amountCents, lead.currency ?? currency)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
