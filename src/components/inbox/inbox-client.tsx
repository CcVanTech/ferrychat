"use client";

import {
  AVISO_INCIERTO,
  cerrarClave,
  claveDeEnvio,
  MENSAJE_EN_EL_HILO,
  MENSAJE_SIN_ANOTAR,
  recordarSinAnotar,
} from "@/lib/envio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, PanelRight } from "lucide-react";
import { cn, formatPhone } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import type { NotaDto } from "@/lib/notas";
import type { EventoHiloDto } from "@/lib/eventos-hilo";
import { CAMBIO_DE_COBRO } from "@/lib/cobro";
import type {
  MessageDto,
  QuotedMessageDto,
} from "@/lib/types";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { canalReacciona, MOTIVO_VENTANA_CERRADA, type ReaccionDto } from "@/lib/reacciones";
import { ChannelBadge } from "@/components/channel-badge";
import { useEvents } from "@/components/use-events";
import { ConversationList } from "./conversation-list";
import { useFijar } from "./use-fijar";
import { PinHeaderButton } from "./pin-toggle";
import { MessageThread } from "./message-thread";
import { Composer } from "./composer";
import {
  EVENTO_ABRIR_CONVERSACION,
  setConversacionAbierta,
} from "@/components/avisos-de-mensajes";
import { citaDe, PEDIR_EN_TEXTO } from "./helpers";
import { marcarBandejaMontada } from "@/lib/lista-compartida";
import { buscarChat, useListaChats } from "./use-lista-chats";
import { ContactPanel } from "./contact-panel";
import { Button } from "@/components/ui/button";
import { FranjaSaldo } from "@/components/orders/saldo-a-la-vista";
import { useSaldosPorContacto } from "@/components/orders/use-saldos-por-contacto";
import {
  AVISO_SIN_CHAT, conversacionDeUrl, creacionDeUrl, escribirUrlDeBandeja, EVENTO_VER_EN_CHAT,
} from "@/lib/url-bandeja";
import { Skeleton, SkeletonRegion, useDiferido } from "@/components/ui/skeleton";
import {
  actualizarMensaje,
  cargarAntes,
  cargarDespues,
  desdeCatchUp,
  esAlPresente,
  ESTADO_HILO_VACIO,
  fusionarEnVivo,
  fusionarEstado,
  hiloInicial,
  mensajesDelHilo,
  sincronizarConUltimaPagina,
  type EstadoHilo,
  type PaginaHilo,
} from "@/lib/hilo-por-partes";

/**
 * Texto que ya salió del compositor pero cuyo POST todavía viaja. Existe solo
 * en el cliente: se pinta como burbuja "enviando" para que escribir el
 * siguiente renglón no espere a Meta (~1,5 s de ida y vuelta).
 */
type PendingOut = {
  id: string;
  conversationId: string;
  text: string;
  /** 039: la cita viaja también en la burbuja provisional. */
  replyTo: QuotedMessageDto | null;
  createdAt: string;
};

/**
 * `xl` es el umbral donde caben las tres columnas (lista + hilo + detalles).
 * Debajo, el panel de detalles flota sobre el hilo. Debe coincidir con el
 * breakpoint `xl:` que usan las clases de la sección de detalles.
 */
const PANEL_MEDIA_QUERY = "(min-width: 1280px)";
const isWideEnoughForPanel = () =>
  typeof window !== "undefined" && window.matchMedia(PANEL_MEDIA_QUERY).matches;

export function InboxClient({
  channels,
  demoDisponible = false,
  canDelete = false,
  pedidos = false,
  puedeAbonar = false,
  agenteIa = false,
  puedePrivacidad = false,
}: {
  channels: readonly Channel[];
  /** 026 — Eliminar es irreversible: solo quien administra ve la opción. */
  canDelete?: boolean;
  /** La demo no existe en producción; lo decide el servidor. */
  demoDisponible?: boolean;
  pedidos?: boolean;
  /** 134 — Con permiso, la franja de saldo ofrece «Registrar abono». */
  puedeAbonar?: boolean;
  /** 2.2 — Módulo de agente de IA activado (oculta tarjetas/acciones de IA). */
  agenteIa?: boolean;
  /** 118 — Propietario/Administrador: acciones de privacidad en la ficha. */
  puedePrivacidad?: boolean;
}) {
  const multiChannel = channels.length > 1;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // 113 — La lista llega por partes y filtrada desde el servidor.
  const lista = useListaChats(selectedId);
  const { refrescarLista, quitar: quitarDeLista, recordar } = lista;
  // 113 — El hilo se carga por partes (últimos 50, anteriores, alrededor…).
  const [hilo, setHilo] = useState<EstadoHilo>(ESTADO_HILO_VACIO);
  const messages = useMemo(() => mensajesDelHilo(hilo), [hilo]);
  const hiloRef = useRef(hilo);
  hiloRef.current = hilo;
  const [cargandoAnteriores, setCargandoAnteriores] = useState(false);
  const [errorAnteriores, setErrorAnteriores] = useState<string | null>(null);
  const [cargandoPosteriores, setCargandoPosteriores] = useState(false);
  const [errorPosteriores, setErrorPosteriores] = useState<string | null>(null);
  // Cambia al reemplazar la ventana (abrir, alrededor o «Ir a lo último»).
  const [ventanaNonce, setVentanaNonce] = useState(0);
  const ventanaRef = useRef(0);
  const cargandoAnterioresRef = useRef(false);
  const cargandoPosterioresRef = useRef(false);
  // 050 — Las notas internas de la conversación abierta.
  const [notas, setNotas] = useState<NotaDto[]>([]);
  // Hilo vacío mientras carga la conversación recién abierta (esqueleto tras ~150 ms).
  const [cargandoHilo, setCargandoHilo] = useState(false);
  // 054 — Cambios de etapa y traspaso, para pintarlos en el hilo.
  const [eventos, setEventos] = useState<EventoHiloDto[]>([]);
  const [pending, setPending] = useState<PendingOut[]>([]);
  // 039: el mensaje al que se está respondiendo citando.
  const [replyTo, setReplyTo] = useState<MessageDto | null>(null);
  // 074: texto sugerido para la caja (pedir en texto un mensaje no soportado).
  const [draft, setDraft] = useState<{
    conversationId: string;
    text: string;
    nonce: number;
  } | null>(null);
  // Arranca cerrado: en pantallas angostas el panel de detalles es un cajón
  // ENCIMA del hilo, así que abrirlo por defecto taparía la conversación. El
  // efecto de abajo lo abre solo si de veras hay tres columnas de ancho.
  const [panelOpen, setPanelOpen] = useState(false);
  // Se incrementa con cada evento SSE que puede cambiar la etapa/lead o el
  // estado del agente: el panel de detalles lo observa y refetch en vivo.
  const [detailRev, setDetailRev] = useState(0);

  useEffect(() => {
    if (!isWideEnoughForPanel()) return;
    setPanelOpen(localStorage.getItem("ferrychat.panelOpen") !== "false");
  }, []);
  const togglePanel = useCallback((open: boolean) => {
    setPanelOpen(open);
    // La preferencia es de escritorio: abrir el cajón en el teléfono no debe
    // reescribir cómo queda la Bandeja en la computadora.
    if (isWideEnoughForPanel()) {
      localStorage.setItem("ferrychat.panelOpen", String(open));
    }
  }, []);
  const saldos = useSaldosPorContacto(pedidos);
  // 134 — Pedido que la franja de saldo pide abrir en Cobro.
  const [cobroPedido, setCobroPedido] = useState<{ conversationId: string; orderId: string } | null>(null);
  const cobroAbierto = useCallback(() => setCobroPedido(null), []);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const creacionEnCurso = useRef<{ orderId: string; direccion: string } | null>(null);
  const cancelarSaltoDePedido = useCallback(() => {
    creacionEnCurso.current = null;
    if (creacionDeUrl(window.location.search) !== null) escribirUrlDeBandeja({ sinCreacion: true });
  }, []);
  useEffect(() => () => { creacionEnCurso.current = null; }, []);
  // 045 — El aviso sonoro no suena por la conversación que ya estás mirando.
  useEffect(() => {
    setConversacionAbierta(selectedId);
    return () => setConversacionAbierta(null);
  }, [selectedId]);
  const tmpSeq = useRef(0);
  // Los envíos salen en fila: el compositor ya no espera, pero WhatsApp debe
  // recibir "hola" antes que el renglón siguiente. Sin esta cadena, dos POST
  // simultáneos pueden llegar a Meta en desorden.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());

  // 070 — Chats fijados (de cada usuario).
  const fijar = useFijar(lista.chats, lista.marcar, refrescarLista);
  useEffect(() => marcarBandejaMontada(), []);

  /**
   * 113 — Carga (o reemplaza) la ventana visible: últimos 50 o `alrededor` de
   * un mensaje. Cada carga abre una ventana nueva: una respuesta que llegue
   * después de cambiar de chat o de ventana se descarta.
   */
  const cargarVentana = useCallback(
    async (
      conversationId: string,
      opciones: { alrededor?: string; limpiar?: boolean } = {}
    ) => {
      const ventana = ++ventanaRef.current;
      cargandoAnterioresRef.current = false;
      cargandoPosterioresRef.current = false;
      setCargandoAnteriores(false);
      setErrorAnteriores(null);
      setCargandoPosteriores(false);
      setErrorPosteriores(null);
      if (opciones.limpiar !== false) {
        setHilo(ESTADO_HILO_VACIO);
        setCargandoHilo(true);
      }
      setVentanaNonce((n) => n + 1);

      const pedir = async (params: URLSearchParams) => {
        const res = await fetch(
          `/api/conversations/${conversationId}/messages?${params.toString()}`
        ).catch(() => null);
        if (!res?.ok) return null;
        return (await res.json().catch(() => null)) as PaginaHilo | null;
      };
      const params = new URLSearchParams({ limit: "50" });
      if (opciones.alrededor) params.set("alrededor", opciones.alrededor);
      let data = await pedir(params);
      if (!data && opciones.alrededor) {
        // El mensaje citado o buscado pudo borrarse: mejor la última página
        // que dejar el hilo vacío.
        data = await pedir(new URLSearchParams({ limit: "50" }));
      }
      if (
        selectedIdRef.current !== conversationId ||
        ventanaRef.current !== ventana
      ) {
        return;
      }
      if (data) setHilo(hiloInicial(data));
      if (opciones.limpiar !== false) setCargandoHilo(false);
    },
    []
  );

  /** 113 — Los 50 anteriores, con `antes`; conserva el resto del hilo. */
  const cargarAnteriores = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id || cargandoAnterioresRef.current) return;
    const primero = hiloRef.current.tramos[0];
    if (!primero?.hayAnteriores || !primero.cursorAnterior) return;
    const cursor = primero.cursorAnterior;
    const ventana = ventanaRef.current;
    cargandoAnterioresRef.current = true;
    setCargandoAnteriores(true);
    setErrorAnteriores(null);
    const params = new URLSearchParams({ limit: "50", antes: cursor });
    const res = await fetch(
      `/api/conversations/${id}/messages?${params.toString()}`
    ).catch(() => null);
    if (selectedIdRef.current !== id || ventanaRef.current !== ventana) return;
    if (!res?.ok) {
      cargandoAnterioresRef.current = false;
      setCargandoAnteriores(false);
      setErrorAnteriores("No se pudieron cargar los mensajes anteriores.");
      return;
    }
    const data = (await res.json().catch(() => null)) as PaginaHilo | null;
    if (selectedIdRef.current !== id || ventanaRef.current !== ventana) return;
    cargandoAnterioresRef.current = false;
    setCargandoAnteriores(false);
    if (data) setHilo((prev) => cargarAntes(prev, data, cursor));
  }, []);

  /** 113 — Los 50 siguientes, con `despues`, para bajar de una ventana antigua. */
  const cargarPosteriores = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id || cargandoPosterioresRef.current) return;
    const ultimo = hiloRef.current.tramos.at(-1);
    if (!ultimo?.hayPosteriores || !ultimo.cursorSiguiente) return;
    const cursor = ultimo.cursorSiguiente;
    const ventana = ventanaRef.current;
    cargandoPosterioresRef.current = true;
    setCargandoPosteriores(true);
    setErrorPosteriores(null);
    const params = new URLSearchParams({ limit: "50", despues: cursor });
    const res = await fetch(
      `/api/conversations/${id}/messages?${params.toString()}`
    ).catch(() => null);
    if (selectedIdRef.current !== id || ventanaRef.current !== ventana) return;
    if (!res?.ok) {
      cargandoPosterioresRef.current = false;
      setCargandoPosteriores(false);
      setErrorPosteriores("No se pudieron cargar los mensajes más recientes.");
      return;
    }
    const data = (await res.json().catch(() => null)) as PaginaHilo | null;
    if (selectedIdRef.current !== id || ventanaRef.current !== ventana) return;
    cargandoPosterioresRef.current = false;
    setCargandoPosteriores(false);
    if (data) setHilo((prev) => cargarDespues(prev, data, cursor));
  }, []);

  /**
   * 113 — Relee la última página y la fusiona (tras enviar, reenviar o
   * reconectar): conserva lo ya cargado, deduplica y nunca deja huecos.
   */
  const sincronizarUltimos = useCallback(async (conversationId: string) => {
    const ventana = ventanaRef.current;
    const res = await fetch(
      `/api/conversations/${conversationId}/messages?limit=50`
    ).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json().catch(() => null)) as PaginaHilo | null;
    if (!data) return;
    if (
      selectedIdRef.current !== conversationId ||
      ventanaRef.current !== ventana
    ) {
      return;
    }
    const eraAntigua = !esAlPresente(hiloRef.current);
    setHilo((prev) => sincronizarConUltimaPagina(prev, data));
    if (eraAntigua) setVentanaNonce((n) => n + 1);
  }, []);

  /** 113 — Catch-up del hilo al reconectar, sin bajar el historial entero. */
  const reconciliarHilo = useCallback(async (conversationId: string) => {
    const estado = hiloRef.current;
    if (estado.tramos.length === 0 || !esAlPresente(estado)) return;
    const ventana = ventanaRef.current;
    const ultimo = estado.tramos.at(-1)!.mensajes.at(-1);
    const params = new URLSearchParams({ limit: "50" });
    if (ultimo) {
      // La clave es la llegada del servidor; la hora de WhatsApp no ordena.
      params.set("since", desdeCatchUp(ultimo));
    }
    const res = await fetch(
      `/api/conversations/${conversationId}/messages?${params.toString()}`
    ).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json().catch(() => null)) as PaginaHilo | null;
    if (!data || data.messages.length === 0) return;
    if (
      selectedIdRef.current !== conversationId ||
      ventanaRef.current !== ventana
    ) {
      return;
    }
    setHilo((prev) => sincronizarConUltimaPagina(prev, data));
  }, []);

  /** 113 — Vuelve de una ventana antigua a los últimos 50. */
  const irALoUltimo = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id) return;
    await cargarVentana(id, { limpiar: false });
  }, [cargarVentana]);

  const refetchNotas = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/notes`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { notas: NotaDto[] };
    if (selectedIdRef.current === conversationId) setNotas(data.notas);
  }, []);

  const refetchEventos = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/eventos`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { eventos: EventoHiloDto[] };
    if (selectedIdRef.current === conversationId) setEventos(data.eventos);
  }, []);

  useEffect(() => {
    const actualizar = () => {
      if (selectedIdRef.current) void refetchEventos(selectedIdRef.current);
    };
    window.addEventListener(CAMBIO_DE_COBRO, actualizar);
    return () => window.removeEventListener(CAMBIO_DE_COBRO, actualizar);
  }, [refetchEventos]);

  const select = useCallback(
    (id: string, opciones?: { alrededor?: string; marcarLeido?: boolean }) => {
      creacionEnCurso.current = null;
      // 103 — El pedido del hash es de la conversación que dice la dirección:
      // al pasar a otra se quita; si se llega por el enlace, se conserva.
      escribirUrlDeBandeja({
        conversacion: id,
        sinContacto: true,
        sinCreacion: true,
        ...(conversacionDeUrl(window.location.search) === id ? {} : { pedido: null }),
      });
      selectedIdRef.current = id;
      setSelectedId(id);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
      void cargarVentana(id, opciones);
      void refetchNotas(id);
      void refetchEventos(id);
      if (opciones?.marcarLeido !== false) void fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ markRead: true }),
      });
    },
    [cargarVentana, refetchNotas, refetchEventos]
  );

  // 079 — Mensaje al que saltar, elegido en el buscador de la Bandeja.
  const [salto, setSalto] = useState<{ conversationId: string; messageId: string; nonce: number } | null>(null);
  const abrirMensaje = useCallback(
    (r: { conversationId: string; messageId: string | null }, marcarLeido = true) => {
      cancelarSaltoDePedido();
      setPedida(null);
      setSalto(r.messageId ? { conversationId: r.conversationId, messageId: r.messageId, nonce: Date.now() } : null);
      // 135 — Sin mensajes en el chat no hay ventana que pedir.
      const alrededor = r.messageId || undefined;
      if (selectedIdRef.current !== r.conversationId) {
        // 113 — Si el mensaje no está en los últimos 50, se pide su ventana.
        select(r.conversationId, { alrededor, marcarLeido });
      } else {
        void cargarVentana(r.conversationId, { alrededor });
      }
    },
    [select, cargarVentana, cancelarSaltoDePedido]
  );
  /** 113 — Tocar una cita cuyo original no está cargado: se pide `alrededor`. */
  const saltarAMensaje = useCallback(
    (messageId: string) => {
      const id = selectedIdRef.current;
      if (!id) return;
      cancelarSaltoDePedido();
      setSalto({ conversationId: id, messageId, nonce: Date.now() });
      void cargarVentana(id, { alrededor: messageId });
    },
    [cargarVentana, cancelarSaltoDePedido]
  );
  /** 103 — Lo que pidió la dirección o un aviso y aún no está en la lista. */
  const [pedida, setPedida] = useState<string | null>(null);
  const elegirConversacion = useCallback(
    (id: string) => {
      setSalto(null);
      setPedida(null);
      select(id);
    },
    [select]
  );

  /** 026 — Saca una conversación eliminada de todo lo que esta pestaña recuerda. */
  const quitarConversacion = useCallback((id: string) => {
    quitarDeLista(id);
    setPending((prev) => prev.filter((p) => p.conversationId !== id));
    setPedida((p) => (p === id ? null : p));
    if (selectedIdRef.current === id) {
      escribirUrlDeBandeja({ conversacion: null, pedido: null });
      ventanaRef.current++;
      cargandoAnterioresRef.current = false;
      cargandoPosterioresRef.current = false;
      setSelectedId(null);
      setHilo(ESTADO_HILO_VACIO);
      setCargandoAnteriores(false);
      setErrorAnteriores(null);
      setCargandoPosteriores(false);
      setErrorPosteriores(null);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
      setCargandoHilo(false);
    }
  }, [quitarDeLista]);

  /** 135 — «Ver en el chat»: el servidor dice en qué punto se creó el pedido. */
  const [avisoChat, setAvisoChat] = useState<string | null>(null);
  const irAlPedido = useCallback(
    async (orderId: string, desdeUrl = false) => {
      const direccion = window.location.pathname + window.location.search;
      const peticion = { orderId, direccion };
      creacionEnCurso.current = peticion;
      const vigente = () => creacionEnCurso.current === peticion &&
        direccion === window.location.pathname + window.location.search;
      setAvisoChat(null);
      setPedida(null);
      const res = orderId
        ? await fetch(`/api/orders/${encodeURIComponent(orderId)}/chat`, { cache: "no-store" }).catch(() => null)
        : null;
      const chat = res?.ok
        ? ((await res.json().catch(() => null)) as { conversationId: string; messageId: string | null } | null)
        : null;
      if (!vigente()) return;
      // Un enlace viejo permite ver el chat de su dirección, no marcarlo leído.
      const alterno = desdeUrl && (!orderId || res?.status === 404) ? conversacionDeUrl(window.location.search) : null;
      const destino = chat?.conversationId ?? alterno;
      const fila = destino ? await buscarChat({ id: destino }) : null;
      if (!vigente()) return;
      if (chat && fila) {
        recordar(fila);
        // En pantallas angostas el panel tapa el hilo (sin tocar la preferencia).
        if (!isWideEnoughForPanel()) setPanelOpen(false);
        abrirMensaje(chat);
      } else {
        setAvisoChat(AVISO_SIN_CHAT);
        if (alterno && fila && alterno !== selectedIdRef.current) {
          recordar(fila);
          abrirMensaje({ conversationId: alterno, messageId: null }, false);
        } else if (desdeUrl && conversacionDeUrl(window.location.search) !== selectedIdRef.current) {
          escribirUrlDeBandeja({ conversacion: selectedIdRef.current, pedido: null, sinCreacion: true });
        }
      }
      cancelarSaltoDePedido();
    },
    [abrirMensaje, cancelarSaltoDePedido, recordar]
  );
  useEffect(() => {
    const alPedir = (e: Event) => void irAlPedido((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_VER_EN_CHAT, alPedir);
    return () => window.removeEventListener(EVENTO_VER_EN_CHAT, alPedir);
  }, [irAlPedido]);

  // 103 — La dirección manda: `?conversation=` (enlace, recarga o aviso) y
  // `?contact=` (Contactos/Pipeline). `searchParams` solo avisa de que cambió:
  // se lee `window.location`, que ya tiene lo último que escribimos.
  const searchParams = useSearchParams();
  useEffect(() => {
    const creacion = creacionDeUrl(window.location.search);
    if (creacion !== null) {
      const enCurso = creacionEnCurso.current;
      if (creacion !== enCurso?.orderId || enCurso.direccion !== window.location.pathname + window.location.search) {
        void irAlPedido(creacion, true);
      }
      return;
    }
    const enUrl = conversacionDeUrl(window.location.search);
    // Lo que escribimos nosotros ya está abierto: pedirlo otra vez pisaría un
    // aviso que llegue antes de que Next termine de enterarse.
    if (enUrl) {
      if (enUrl !== selectedIdRef.current) setPedida(enUrl);
    }
    // Navegar a `/inbox` a secas no cierra el hilo: se vuelve a anotar.
    else if (selectedIdRef.current && !searchParams.get("contact")) {
      escribirUrlDeBandeja({ conversacion: selectedIdRef.current });
    }
  }, [searchParams, irAlPedido]);
  // 056 — Al tocar un aviso del sistema de la conversación que ya dice la URL.
  useEffect(() => {
    const alPedir = (e: Event) => {
      cancelarSaltoDePedido();
      setPedida((e as CustomEvent<string>).detail);
    };
    window.addEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
    return () => window.removeEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
  }, [cancelarSaltoDePedido]);
  const chatsRef = useRef(lista.chats);
  chatsRef.current = lista.chats;
  const hayLista = lista.chats !== null;
  useEffect(() => {
    if (!pedida) return;
    let vigente = true;
    const abrir = () => {
      setPedida(null);
      if (selectedIdRef.current !== pedida) select(pedida);
    };
    if (chatsRef.current?.some((c) => c.id === pedida)) {
      abrir();
      return;
    }
    // 113 — No está entre los cargados: se pide aparte. Si no existe (o se
    // eliminó) se olvida, para que no salte más tarde.
    void buscarChat({ id: pedida }).then((chat) => {
      if (!vigente || chat === undefined) return;
      if (chat) {
        recordar(chat);
        return abrir();
      }
      setPedida(null);
      if (conversacionDeUrl(window.location.search) === pedida) {
        escribirUrlDeBandeja({ conversacion: selectedIdRef.current, pedido: null });
      }
    });
    return () => {
      vigente = false;
    };
  }, [pedida, select, recordar]);
  const contactParam = searchParams.get("contact");
  useEffect(() => {
    if (!contactParam || !hayLista || selectedIdRef.current || creacionEnCurso.current || conversacionDeUrl(window.location.search)) return;
    const match = chatsRef.current?.find((c) => c.contact.id === contactParam);
    if (match) return select(match.id);
    let vigente = true;
    void buscarChat({ contacto: contactParam }).then((chat) => {
      if (vigente && chat && !selectedIdRef.current) {
        recordar(chat);
        select(chat.id);
      }
    });
    return () => {
      vigente = false;
    };
  }, [contactParam, hayLista, select, recordar]);

  /** 103 — Un enlace a un pedido abre el panel sin tocar la preferencia guardada. */
  const abrirPanelPorEnlace = useCallback(() => setPanelOpen(true), []);

  useEvents({
    // 050 — Se relee la lista: `puedeBorrar` depende de quién mira.
    onNoteNew: ({ conversationId }) => {
      if (selectedIdRef.current === conversationId) void refetchNotas(conversationId);
    },
    onNoteDeleted: ({ conversationId, noteId }) => {
      if (selectedIdRef.current === conversationId) {
        setNotas((prev) => prev.filter((n) => n.id !== noteId));
      }
    },
    onMessageNew: ({ conversationId, message }) => {
      if (selectedIdRef.current === conversationId) {
        const m = message as MessageDto;
        const eraPresente = esAlPresente(hiloRef.current);
        setHilo((prev) => fusionarEnVivo(prev, [m]));
        if (eraPresente) {
          void fetch(`/api/conversations/${conversationId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ markRead: true }),
          });
        }
      }
      void refrescarLista(conversationId);
      // Un entrante nuevo puede crear/mover el lead: refresca el panel.
      setDetailRev((v) => v + 1);
    },
    // 072 — Una reacción nueva (del cliente o de alguien del equipo).
    onReactionUpdated: ({ conversationId, messageId, reactions }) => {
      if (selectedIdRef.current !== conversationId) return;
      setHilo((prev) =>
        actualizarMensaje(prev, messageId, (m) => ({
          ...m,
          reactions: reactions as ReaccionDto[],
        }))
      );
    },
    // 074 — El cliente (o el negocio desde el teléfono) editó un mensaje.
    onMessageUpdated: ({ conversationId, messageId, text, caption, editedAt, originalText }) => {
      void refrescarLista(conversationId); // la vista previa de la lista puede ser ese mensaje
      if (selectedIdRef.current !== conversationId) return;
      setHilo((prev) =>
        actualizarMensaje(prev, messageId, (m) => ({
          ...m,
          text,
          media: caption !== null && m.media ? { ...m.media, caption } : m.media,
          editedAt,
          originalText,
        }))
      );
    },
    onMessageMedia: ({ conversationId, messageId, media }) => {
      if (selectedIdRef.current !== conversationId) return;
      setHilo((prev) =>
        actualizarMensaje(prev, messageId, (m) => ({
          ...m,
          media: media as MessageDto["media"],
        }))
      );
    },
    onMessageStatus: ({ conversationId, messageId, status, error }) => {
      if (selectedIdRef.current !== conversationId) return;
      setHilo((prev) =>
        actualizarMensaje(prev, messageId, (m) => {
          const nuevoEstado = fusionarEstado(m.status, status as MessageDto["status"]);
          return {
            ...m,
            status: nuevoEstado,
            error:
              nuevoEstado === "failed" ? (error ?? m.error ?? null) : nuevoEstado === "pending" ? m.error : null,
          };
        })
      );
    },
    onConversationUpdated: (data) => {
      void refrescarLista((data as { conversation?: { id?: string } } | undefined)?.conversation?.id);
      // 054 — Cambió la etapa o la IA: el hilo pinta el evento en vivo.
      if (selectedIdRef.current) void refetchEventos(selectedIdRef.current);
      // El agente movió de etapa o cambió el handoff: refresca el panel en vivo.
      setDetailRev((v) => v + 1);
    },
    onConversationDeleted: ({ conversationId }) => {
      // 026: la eliminó alguien del equipo (o esta misma pestaña). Se quita
      // ya, sin esperar al refetch, para que nadie le escriba a un hilo que
      // no existe.
      quitarConversacion(conversationId);
      void refrescarLista();
    },
    onReconnect: () => {
      // 113 — Catch-up del hilo con `since` (sin bajar el historial entero).
      void lista.reconciliar();
      if (selectedIdRef.current) {
        void reconciliarHilo(selectedIdRef.current);
        void refetchEventos(selectedIdRef.current);
      }
      setDetailRev((v) => v + 1);
    },
  });

  const selected = lista.seleccionada;

  /**
   * Hilo visible = lo confirmado + lo que aún viaja. El mensaje real puede
   * llegar por refetch o por SSE antes de que retiremos el provisional, así
   * que cada pendiente se empareja con UN mensaje real (no por texto suelto:
   * mandar "hola" dos veces seguidas no debe borrar la segunda burbuja).
   */
  // 072 — Reaccionar como equipo ("" la quita). Devuelve el motivo si falla.
  const reaccionar = useCallback(
    async (m: MessageDto, emoji: string): Promise<string | null> => {
      const res = await fetch(
        `/api/conversations/${m.conversationId}/messages/${m.id}/reaction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ emoji }),
        }
      ).catch(() => null);
      if (!res) return "Sin conexión con el servidor";
      const data = (await res.json().catch(() => null)) as {
        reactions?: ReaccionDto[];
        error?: { message?: string };
      } | null;
      if (!res.ok) return data?.error?.message ?? "No se pudo enviar la reacción";
      setHilo((prev) =>
        actualizarMensaje(prev, m.id, (x) => ({
          ...x,
          reactions: data?.reactions ?? [],
        }))
      );
      return null;
    },
    []
  );

  const thread = useMemo(() => {
    const propios = pending.filter((p) => p.conversationId === selectedId);
    if (propios.length === 0) return messages;
    const emparejados = new Set<string>();
    const visibles = propios.filter((p) => {
      const real = messages.find(
        (m) =>
          !emparejados.has(m.id) &&
          m.direction === "out" &&
          m.text === p.text &&
          Date.parse(m.createdAt) >= Date.parse(p.createdAt) - 60_000
      );
      if (real) emparejados.add(real.id);
      return !real;
    });
    if (visibles.length === 0) return messages;
    return [
      ...messages,
      ...visibles.map<MessageDto>((p) => ({
        id: p.id,
        conversationId: p.conversationId,
        direction: "out",
        type: "text",
        text: p.text,
        status: "pending",
        error: null,
        aiGenerated: false,
        origin: "operator",
        media: null,
        quotable: false,
        replyTo: p.replyTo,
        createdAt: p.createdAt,
      })),
    ];
  }, [messages, pending, selectedId]);
  // El hilo vacío durante la carga de otra conversación muestra su esqueleto tras ~150 ms.
  const esqueletoHiloVisible = useDiferido(cargandoHilo && thread.length === 0);

  /**
   * El compositor NO espera a que esto termine: limpia su campo al instante y
   * aquí se pinta la burbuja "enviando". Si el envío falla, la burbuja se
   * retira y el error vuelve al compositor, que devuelve el texto — un mensaje
   * jamás se pierde en silencio.
   */
  const sendText = useCallback(
    async (text: string, cita: MessageDto | null = null): Promise<string | null> => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return "Sin conversación seleccionada";

      const tmpId = `tmp_${++tmpSeq.current}`;
      setPending((prev) => [
        ...prev,
        {
          id: tmpId,
          conversationId,
          text,
          replyTo: cita ? citaDe(cita) : null,
          createdAt: new Date().toISOString(),
        },
      ]);
      const drop = () => setPending((prev) => prev.filter((p) => p.id !== tmpId));

      const run = async (): Promise<string | null> => {
        // Aquí y no antes: dos «ok» seguidos son dos envíos, no un reintento.
        const firma = `${conversationId}|texto|${cita?.id ?? ""}|${text}`;
        const clientKey = claveDeEnvio(firma);
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            cita ? { text, replyToMessageId: cita.id, clientKey } : { text, clientKey }
          ),
        }).catch(() => null);
        if (!res) {
          drop();
          return AVISO_INCIERTO;
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: { code?: string; message?: string };
          } | null;
          // El mensaje en duda ya está en el hilo: se trae y no vuelve a la caja.
          if (data?.error?.code === "send_unknown") {
            cerrarClave(firma);
            await sincronizarUltimos(conversationId);
            drop();
            return MENSAJE_EN_EL_HILO;
          }
          drop();
          if (data?.error?.code === "send_unknown_unsaved") {
            recordarSinAnotar(firma);
            return MENSAJE_SIN_ANOTAR;
          }
          return data?.error?.message ?? (res.status >= 500 ? AVISO_INCIERTO : "No se pudo enviar el mensaje");
        }
        cerrarClave(firma);
        // Primero traer el mensaje real, después quitar el provisional: al
        // revés, la burbuja parpadearía. Se fusiona con lo ya cargado.
        await sincronizarUltimos(conversationId);
        drop();
        void refrescarLista(conversationId);
        return null;
      };

      const queued = sendQueue.current.then(run, run);
      sendQueue.current = queued.catch(() => null);
      return queued;
    },
    [sincronizarUltimos, refrescarLista]
  );

  const patchConversation = useCallback(
    async (patch: {
      aiEnabled?: boolean;
      reactivate?: boolean;
      pauseFor?: "1h" | "manana" | "indefinida";
    }) => {
      if (!agenteIa) return;
      if (!selectedIdRef.current) return;
      await fetch(`/api/conversations/${selectedIdRef.current}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => null);
      void refrescarLista(selectedIdRef.current ?? undefined);
    },
    [refrescarLista, agenteIa]
  );

  /** 026 — Devuelve el mensaje de error, o null si la conversación ya no existe. Solo hilo. */
  const deleteConversation = useCallback(
    async (): Promise<string | null> => {
      const id = selectedIdRef.current;
      if (!id) return "Sin conversación seleccionada";
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" }).catch(() => null);
      if (!res) return "Sin conexión con el servidor";
      // 404 = otra persona la eliminó primero: para quien lo pidió, ya está.
      if (!res.ok && res.status !== 404) {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        return data?.error?.message ?? "No se pudo eliminar la conversación";
      }
      quitarConversacion(id);
      void refrescarLista();
      return null;
    },
    [quitarConversacion, refrescarLista]
  );

  return (
    // 061 · D3 — En escritorio, la lista, el hilo y el panel son tarjetas
    // separadas sobre el marco.
    <div className="flex h-full lg:gap-[var(--hueco)]">
      {avisoChat && (
        <div role="alert" className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl border border-warning-soft bg-warning-tint py-1 pl-4 pr-1 text-[13px] text-warning-text shadow-pop">
          <p className="flex-1 py-2">{avisoChat}</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAvisoChat(null)}>Cerrar</Button>
        </div>
      )}
      {/* Móvil: una columna a la vez. La lista cede la pantalla completa al
          hilo en cuanto hay conversación elegida (patrón maestro-detalle). */}
      <section
        className={cn(
          "w-full shrink-0 overflow-hidden md:w-[300px] md:border-r lg:w-[340px] lg:overflow-visible lg:border-r-0",
          selected && "max-md:hidden"
        )}
      >
        {fijar.error && (
          <p data-aviso-fijar role="status" className="border-b px-4 py-2.5 text-xs text-danger-text">
            {fijar.error}
          </p>
        )}
        <ConversationList
          lista={lista}
          channels={channels}
          selectedId={selectedId}
          agenteIa={agenteIa}
          onSelect={elegirConversacion}
          onTogglePin={(c) => void fijar.toggle(c)}
          onSeeded={() => void lista.reconciliar()}
          demoDisponible={demoDisponible}
          onOpenMessage={abrirMensaje}
          saldos={saldos}
        />
      </section>

      <section
        className={cn(
          "flex min-w-0 flex-1 flex-col lg:gap-[var(--hueco)]",
          !selected && "max-md:hidden"
        )}
      >
        {selected ? (
          <>
            <header className="flex items-center justify-between gap-1 border-b bg-background px-2 py-2.5 md:px-4 lg:tarjeta lg:border-b-0 lg:px-5 lg:py-3">
              {/* Volver a la lista: en móvil el hilo ocupa toda la pantalla. */}
              <button
                onClick={() => {
                  escribirUrlDeBandeja({ conversacion: null, pedido: null });
                  setSelectedId(null);
                }}
                aria-label="Volver a las conversaciones"
                className="shrink-0 rounded-md p-1.5 text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-3 p-1">
                <ContactAvatar
                  name={selected.contact.name}
                  seed={selected.contact.id}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold leading-tight tracking-tight lg:text-[18px] lg:font-semibold">
                    {multiChannel && <ChannelBadge channel={selected.channel} />}
                    <span className="truncate">{selected.contact.name}</span>
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 font-mono text-[10.5px] tracking-[0.04em]",
                      selected.windowOpen
                        ? "font-medium text-success-text"
                        : selected.humanWindow?.open
                          ? "font-medium text-info-text"
                          : "text-text-3"
                    )}
                  >
                    {selected.windowOpen
                      ? "ventana abierta"
                      : selected.humanWindow?.open
                        ? // 024: pasadas 24 h en Instagram o Messenger solo
                          // contesta una persona. No se llama «atención
                          // humana»: eso ya es el traspaso, con la IA en pausa.
                          "ventana humana"
                        : selected.contact.phone
                        ? formatPhone(selected.contact.phone)
                        : // Instagram no tiene teléfono: decir "Sin teléfono"
                          // sería contestar una pregunta que nadie hizo.
                          CHANNEL_LABEL[selected.channel]}
                  </p>
                </div>
              </div>
              <PinHeaderButton
                pinned={Boolean(selected.pinnedAt)}
                onToggle={() => void fijar.toggle(selected)}
              />
              {!panelOpen && (
                <button
                  onClick={() => togglePanel(true)}
                  aria-label="Mostrar detalles"
                  className="shrink-0 rounded-full border border-border-strong p-1.5 text-text-3 transition-colors hover:border-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PanelRight className="h-4 w-4" strokeWidth={1.7} />
                </button>
              )}
            </header>
            {!selected.isTest && (
              <FranjaSaldo
                key={`saldo-${selected.id}`}
                pedidos={saldos.porContacto[selected.contact.id]}
                onAbonar={puedeAbonar ? (orderId) => {
                  setCobroPedido({ conversationId: selected.id, orderId });
                  setPanelOpen(true);
                } : undefined}
              />
            )}
            <Composer
              // 028: uno por conversación. Sin la llave, el borrador, el adjunto
              // elegido y el panel abierto pasaban a la siguiente conversación.
              // 043: el hilo va dentro (la zona donde se suelta una imagen es
              // la conversación entera), así que la llave también lo reinicia
              // a él: el aviso «Imagen reenviada a…» no pasa a otra.
              key={selected.id}
              conversation={selected}
              agenteIa={agenteIa}
              onSend={sendText}
              replyTo={replyTo?.conversationId === selected.id ? replyTo : null}
              onReplyChange={setReplyTo}
              draft={draft?.conversationId === selected.id ? draft : null}
              onSent={() => {
                if (selectedIdRef.current)
                  void sincronizarUltimos(selectedIdRef.current);
                void refrescarLista();
              }}
              onNota={async (texto) => {
                const id = selected.id;
                const res = await fetch(`/api/conversations/${id}/notes`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ texto }),
                }).catch(() => null);
                if (!res?.ok) {
                  const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
                  return d?.error?.message ?? "No se pudo guardar la nota. Revisa la conexión.";
                }
                const { nota } = (await res.json()) as { nota: NotaDto };
                if (selectedIdRef.current === id) {
                  setNotas((prev) => (prev.some((n) => n.id === nota.id) ? prev : [...prev, nota]));
                }
                return null;
              }}
            >
              {cargandoHilo && thread.length === 0 ? (
                // Antes del esqueleto diferido, el hueco del hilo: sin él, el
                // compositor salta arriba durante un instante.
                esqueletoHiloVisible ? <EsqueletoHilo texto="Cargando mensajes…" /> : <div aria-hidden className="flex-1" />
              ) : (
              <MessageThread
                key={selected.id}
                irA={salto?.conversationId === selected.id ? salto : null}
                messages={thread}
                notas={notas}
                eventos={eventos}
                agenteIa={agenteIa}
                ventanaNonce={ventanaNonce}
                hayAnteriores={hilo.tramos[0]?.hayAnteriores ?? false}
                cargandoAnteriores={cargandoAnteriores}
                errorAnteriores={errorAnteriores}
                onCargarAnteriores={() => void cargarAnteriores()}
                hayPosteriores={hilo.tramos.at(-1)?.hayPosteriores ?? false}
                cargandoPosteriores={cargandoPosteriores}
                errorPosteriores={errorPosteriores}
                onCargarPosteriores={() => void cargarPosteriores()}
                esVentanaAntigua={
                  hilo.tramos.length > 0 && !esAlPresente(hilo)
                }
                nuevos={hilo.nuevos}
                onIrALoUltimo={() => void irALoUltimo()}
                onIrAMensaje={saltarAMensaje}
                onBorrarNota={async (n) => {
                  if (!window.confirm("¿Borrar esta nota interna?")) return;
                  const res = await fetch(`/api/conversations/${n.conversationId}/notes/${n.id}`, {
                    method: "DELETE",
                  }).catch(() => null);
                  if (res?.ok) setNotas((prev) => prev.filter((x) => x.id !== n.id));
                }}
                contactName={selected.contact.name}
                // 072: reaccionar donde el canal lo permite, con la ventana
                // estándar abierta (si no, los botones dicen por qué no).
                onReact={canalReacciona(selected.channel) ? reaccionar : undefined}
                reaccionBloqueada={selected.windowOpen ? null : MOTIVO_VENTANA_CERRADA}
                // 039: citar solo donde el canal lo permite y se puede escribir
                // texto libre (con la ventana cerrada solo salen plantillas).
                onReply={
                  selected.composer.quoteReply && selected.windowOpen
                    ? setReplyTo
                    : undefined
                }
                // 074: pedir en texto lo que no se puede mostrar; solo donde
                // se puede escribir texto libre (ventana abierta).
                onAskPlainText={
                  selected.windowOpen
                    ? () =>
                        setDraft({
                          conversationId: selected.id,
                          text: PEDIR_EN_TEXTO,
                          nonce: Date.now(),
                        })
                    : undefined
                }
                onForwarded={() => {
                  if (selectedIdRef.current)
                    void sincronizarUltimos(selectedIdRef.current);
                  void refrescarLista();
                }}
              />
              )}
            </Composer>
          </>
        ) : (
          <div className="thread-bg flex flex-1 flex-col items-center justify-center gap-2 bg-chat px-6 text-center lg:tarjeta">
            <p className="font-serif text-[24px] italic leading-tight text-text-2">
              Elige una conversación para ver el hilo
            </p>
            <p className="kicker">Bandeja · tiempo real</p>
          </div>
        )}
      </section>

      {/* Velo del cajón de detalles (solo donde no caben tres columnas). */}
      {panelOpen && selected && (
        <button
          aria-label="Cerrar los detalles"
          tabIndex={-1}
          onClick={() => togglePanel(false)}
          className="fixed inset-0 z-30 bg-overlay xl:hidden"
        />
      )}

      <section
        className={cn(
          "shrink-0 overflow-hidden border-l transition-[width] duration-200 xl:tarjeta xl:border-l-0",
          // Debajo de xl no hay ancho para una tercera columna: el panel se
          // vuelve un cajón que entra desde la derecha, encima del hilo.
          "max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40 max-xl:w-auto max-xl:bg-popover max-xl:transition-transform",
          panelOpen && selected
            ? "w-[360px] max-xl:translate-x-0 max-xl:shadow-pop"
            : "w-0 border-l-0 max-xl:translate-x-full xl:hidden"
        )}
      >
        {selected && (
          <div className="h-full w-[360px] max-xl:w-[min(360px,92vw)]">
            {/* 068: `key` por conversación. Sin ella, el estado local (notas,
                borrador de la ficha, confirmación de borrado) sobrevivía al
                cambio de chat, y guardar en ese instante escribía las notas
                del contacto anterior en el nuevo. */}
            <ContactPanel
              // 2.2 — Sin módulo de agente activado la Bandeja es manual: sin
              // tarjetas ni acciones de IA en el panel.
              agenteIa={agenteIa}
              key={selected.id}
              conversation={selected}
              refreshKey={detailRev}
              pedidos={pedidos}
              cobroPedido={cobroPedido?.conversationId === selected.id ? cobroPedido : null}
              onCobroAbierto={cobroAbierto}
              panelAbierto={panelOpen}
              onAbrirPanel={abrirPanelPorEnlace}
              onPatchConversation={patchConversation}
              onDeleteConversation={canDelete ? deleteConversation : undefined}
              onClose={() => togglePanel(false)}
              puedePrivacidad={puedePrivacidad}
            />
          </div>
        )}
      </section>
    </div>
  );
}

/** Hilo vacío mientras carga una conversación: burbujas alternas con su alto aproximado. */
function EsqueletoHilo({ texto }: { texto: string }) {
  const filas: Array<{ lado: "izq" | "der"; alto: string; ancho: string }> = [
    { lado: "izq", alto: "h-[52px]", ancho: "w-[52%]" },
    { lado: "der", alto: "h-[44px]", ancho: "w-[44%]" },
    { lado: "izq", alto: "h-[70px]", ancho: "w-[60%]" },
    { lado: "izq", alto: "h-[40px]", ancho: "w-[38%]" },
    { lado: "der", alto: "h-[58px]", ancho: "w-[50%]" },
  ];
  return (
    <SkeletonRegion texto={texto} className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-5 sm:px-[6%]">
      <div className="flex justify-center">
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      {filas.map((f, i) => (
        <div key={i} className={f.lado === "der" ? "flex justify-end" : "flex justify-start"}>
          <Skeleton className={`${f.alto} ${f.ancho} max-w-[78%] rounded-2xl`} />
        </div>
      ))}
    </SkeletonRegion>
  );
}
