"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ajusteDeScroll } from "@/lib/lista-por-partes";
import type { useListaChats } from "./use-lista-chats";
import { useSearchParams } from "next/navigation";
import { Clock3, Hourglass, Inbox, Megaphone, SlidersHorizontal, Search, Sparkles, UserRound, X } from "lucide-react";
import type { ConversationDto } from "@/lib/types";
import { etiquetaDeOrigen, titularDeOrigen } from "@/lib/anuncios";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import { DEMO_OPCIONES, type DemoOpcionClave } from "@/lib/demos";
import { cn } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Chip } from "@/components/ui/chip";
import { AvisoSaldosSinLeer, ChipDeuda } from "@/components/orders/saldo-a-la-vista";
import type { SaldosDirectorio } from "@/components/orders/use-saldos-por-contacto";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonDato, SkeletonRegion, useDiferido } from "@/components/ui/skeleton";
import { useZonaNegocio } from "@/components/zona-negocio";
import { emptyInboxDescription, formatTime, previewText } from "./helpers";
import { EVENTO_BORRADOR, leerBorrador } from "@/lib/borradores";
import { atajoBandeja, esCampoDeTexto, sirveEscribiendo, vecina } from "@/lib/atajos";
import { hayDialogoAbierto } from "@/components/atajos-globales";
import { etiquetaVence, porVencer } from "@/lib/filtros-bandeja";
import { PinMark, PinRowButton } from "./pin-toggle";
import { ResultadosMensajes, TituloSeccion } from "./resultados-mensajes";
import { buscaEnMensajes } from "@/lib/busqueda-mensajes";
import {
  EVENTO_VER_ESPERANDO,
  estaEsperando,
  minutosDeEspera,
  nivelDeEspera,
  textoMinutos,
} from "@/lib/esperando";
import { useReloj } from "@/components/esperando/estado";
import { COLOR_NIVEL } from "@/components/esperando/aviso-esperando";
import { marcarLeidoEnResumen, useResumen } from "@/lib/resumen-bandeja";

/* Puntos de etapa: los tokens del tema, no hex copiados del tema claro —
   así siguen al acento white-label y se recalculan en oscuro. */
const STAGE_DOT: Record<string, string> = {
  Nuevo: "var(--text-3)",
  "En conversación": "var(--accent)",
  Interesado: "var(--warning)",
  Cliente: "var(--success)",
  Perdido: "var(--danger)",
};
const STAGE_DOT_FALLBACK = "var(--text-3)";

/**
 * Foco por teclado de chips y selector: el anillo de `ui/button`, acento
 * sólido separado del control (el elegido ya ES del color del acento y un
 * anillo pegado se fundiría con él). El suave de los campos
 * (`ring-brand-soft`) queda a ~1.3:1 del fondo: aquí no hay borde que cambie
 * de color para compensarlo, y se veía menos que el del navegador.
 */
const FOCO_SEPARADO =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function InboxEmptyState({
  onSeeded,
  channels,
  demoDisponible,
}: {
  demoDisponible: boolean;
  onSeeded: () => void;
  channels: readonly Channel[];
}) {
  const [seeding, setSeeding] = useState(false);
  const [failed, setFailed] = useState(false);

  async function seed(cliente: DemoOpcionClave) {
    setSeeding(true);
    const res = await fetch("/api/seed/demo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cliente }),
    }).catch(() => null);
    setSeeding(false);
    if (res?.ok) onSeeded();
    else setFailed(true);
  }

  return (
    <EmptyState
      icon={Inbox}
      className="h-full"
      title="Sin conversaciones todavía"
      description={emptyInboxDescription(channels.map((ch) => CHANNEL_LABEL[ch]))}
      action={
        demoDisponible && !failed && (
          <div className="flex flex-col items-stretch gap-2">
            <p className="text-xs text-muted-foreground">
              {seeding ? "Cargando demo…" : "Cargar datos de demostración:"}
            </p>
            {DEMO_OPCIONES.map((opcion) => (
              <Button
                key={opcion.clave}
                size="sm"
                variant="outline"
                disabled={seeding}
                title={opcion.descripcion}
                onClick={() => void seed(opcion.clave)}
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.7} />
                {opcion.etiqueta}
              </Button>
            ))}
          </div>
        )
      }
    />
  );
}

export function ConversationList({
  lista,
  channels,
  selectedId,
  onSelect,
  onSeeded,
  onTogglePin,
  onOpenMessage,
  agenteIa = false,
  demoDisponible = false,
  saldos,
}: {
  /** 134 — Saldo pendiente por contacto; ausente sin permiso de pedidos. */
  saldos?: SaldosDirectorio;
  demoDisponible?: boolean;
  /** 113 — La lista por partes: filtra el servidor. */
  lista: ReturnType<typeof useListaChats>;
  /** Canales encendidos en esta instancia (ADR-001). */
  channels: readonly Channel[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSeeded: () => void;
  /** 070 — Fijar o desfijar el chat (de cada usuario). */
  onTogglePin?: (conversation: ConversationDto) => void;
  /** 079 — Abrir un mensaje encontrado por el buscador. Sin él, no se busca en mensajes. */
  onOpenMessage?: (r: { conversationId: string; messageId: string }) => void;
  /**
   * 2.2 — Módulo de agente de IA activado. En modo manual se oculta la marca
   * de traspaso (`handoffAt`) de la fila; «Espera · …», «Esperando» y la
   * ventana siguen siendo indicadores reales del cliente.
   */
  agenteIa?: boolean;
}) {
  const zona = useZonaNegocio();
  const [query, setQuery] = useState("");
  // 052 (enmienda) — Dos pestañas y un botón «Filtrar» con lo demás.
  // 077 — Y «Esperando»: los clientes que esperan a una persona.
  const [filter, setFilter] = useState<"all" | "unread" | "esperando">("all");
  // Los minutos de espera avanzan solos; no se pide nada al servidor.
  const ahora = useReloj();
  const [soloPorVencer, setSoloPorVencer] = useState(false);
  const [soloAnuncios, setSoloAnuncios] = useState(false);
  const [menuFiltros, setMenuFiltros] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // El menú se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuFiltros) return;
    const fuera = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuFiltros(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuFiltros(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [menuFiltros]);
  const [stage, setStage] = useState<string>("all");
  const [inbox, setInbox] = useState<Channel | "all">("all");
  const inputRef = useRef<HTMLInputElement>(null);
  // 077 — El cintillo y el aviso abren «Esperando» con `?vista=esperando` o,
  // si la Bandeja ya está abierta, con un evento. Se quitan los filtros: lo
  // que se ve tiene que ser lo mismo que contó el cintillo.
  const vista = useSearchParams().get("vista");
  useEffect(() => {
    const ver = (filtro: "esperando" | "unread") => {
      setFilter(filtro);
      setStage("all");
      setSoloPorVencer(false);
      setSoloAnuncios(false);
      setInbox("all");
      if (inputRef.current) inputRef.current.value = "";
      setQuery("");
    };
    const verEsperando = () => ver("esperando");
    if (vista === "esperando") verEsperando();
    if (vista === "no-leidas") ver("unread");
    window.addEventListener(EVENTO_VER_ESPERANDO, verEsperando);
    return () => window.removeEventListener(EVENTO_VER_ESPERANDO, verEsperando);
  }, [vista]);
  // 055 · D3 — Alt+J / Alt+K recorren la lista en el orden que se ve (con los
  // filtros puestos) y «/» lleva al buscador. Se lee lo visible por ref: el
  // oyente se pone una vez.
  const visibleRef = useRef<string[]>([]);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const atajo = atajoBandeja(e);
      if (atajo !== "siguiente" && atajo !== "anterior" && atajo !== "buscar") return;
      if (!sirveEscribiendo(atajo) && esCampoDeTexto(e.target)) return;
      if (hayDialogoAbierto()) return;
      e.preventDefault();
      if (atajo === "buscar") {
        inputRef.current?.focus();
        return;
      }
      const dir = atajo === "siguiente" ? 1 : -1;
      const actual = selectedRef.current;
      const id = vecina(visibleRef.current, actual, dir);
      if (id) return onSelectRef.current(id);
      // 113 — Al final de lo cargado, «siguiente» trae más.
      if (dir === 1) {
        void cargarMasRef.current().then((chats) => {
          if (!chats || selectedRef.current !== actual) return;
          const sig = vecina(chats.map((c) => c.id), actual, 1);
          if (sig) onSelectRef.current(sig);
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // 051 — La lista se repinta cuando un borrador aparece, cambia o se va.
  const [, setBorradores] = useState(0);
  useEffect(() => {
    const avisar = () => setBorradores((v) => v + 1);
    window.addEventListener(EVENTO_BORRADOR, avisar);
    return () => window.removeEventListener(EVENTO_BORRADOR, avisar);
  }, []);

  /**
   * Rescate de lo tecleado ANTES de que hidratara el JS. La caja se pinta en
   * el HTML del servidor, así que se puede escribir en ella mientras carga la
   * página; al montar, React la dejaba vacía y esas pulsaciones se perdían en
   * silencio (el usuario veía la lista entera "sin filtrar"). Por eso el input
   * es NO controlado: el DOM manda y aquí solo adoptamos su valor.
   */
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);

  // 113 — El teclado espera un poco antes de preguntar al servidor.
  const [qPedida, setQPedida] = useState("");
  useEffect(() => {
    if (!query.trim()) return setQPedida("");
    const t = setTimeout(() => setQPedida(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  const { setFiltros } = lista;
  useEffect(() => {
    setFiltros({
      vista: filter,
      q: qPedida,
      stage,
      canal: inbox,
      porVencer: soloPorVencer,
      anuncios: soloAnuncios,
    });
  }, [setFiltros, filter, qPedida, stage, inbox, soloPorVencer, soloAnuncios]);

  const loading = lista.chats === null;
  // Primera carga de la bandeja: esqueleto tras ~150 ms en vez de «Cargando…».
  const esqueletoVisible = useDiferido(loading && !lista.errorInicial);
  // El orden es el del servidor: aquí no se filtra ni se reordena.
  const visible = lista.chats ?? [];
  const vieja = !loading && (lista.atenuada || query.trim() !== qPedida.trim());
  visibleRef.current = vieja ? [] : visible.map((c) => c.id);
  // 113 — Los números salen del resumen del servidor.
  const resumen = useResumen();

  // Más chats al acercarse al final.
  const cargarMasRef = useRef(lista.cargarMas);
  cargarMasRef.current = lista.cargarMas;
  const scrollRef = useRef<HTMLDivElement>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const { hayMas, errorMas } = lista;
  useEffect(() => {
    const fin = finRef.current;
    if (!fin || !hayMas || errorMas || vieja) return;
    const o = new IntersectionObserver(
      (e) => e[0]?.isIntersecting && void cargarMasRef.current(),
      { root: scrollRef.current, rootMargin: "300px" }
    );
    o.observe(fin);
    return () => o.disconnect();
  }, [hayMas, errorMas, vieja, visible.length]);

  // Lo que se está leyendo no se mueve cuando un chat sube arriba.
  const aLaVista = useRef<{ id: string; top: number }[]>([]);
  const anotar = () => {
    const caja = scrollRef.current;
    if (!caja) return;
    const techo = caja.getBoundingClientRect().top;
    aLaVista.current = [];
    for (const li of caja.querySelectorAll<HTMLElement>("li[data-chat]")) {
      const top = li.getBoundingClientRect().top - techo;
      if (top < 0) continue;
      aLaVista.current.push({ id: li.dataset.chat!, top });
      if (aLaVista.current.length === 4) break;
    }
  };
  const vistaPintada = useRef(lista.aplicados);
  useLayoutEffect(() => {
    const caja = scrollRef.current;
    if (!caja) return;
    if (vistaPintada.current !== lista.aplicados) {
      const otra = JSON.stringify(vistaPintada.current) !== JSON.stringify(lista.aplicados);
      vistaPintada.current = lista.aplicados;
      if (otra) caja.scrollTop = 0;
    }
    if (caja.scrollTop > 0) {
      const techo = caja.getBoundingClientRect().top;
      const deltas = aLaVista.current.flatMap(({ id, top }) => {
        const li = caja.querySelector(`li[data-chat="${id}"]`);
        return li ? [li.getBoundingClientRect().top - techo - top] : [];
      });
      caja.scrollTop += ajusteDeScroll(deltas);
    }
    anotar();
  }, [lista.chats, lista.aplicados]);

  const pestanas: { id: typeof filter; label: string; count: number | null }[] = [
    { id: "all", label: "Todas", count: resumen?.total ?? null },
    { id: "unread", label: "No leídas", count: resumen?.chatsSinLeer ?? null },
    { id: "esperando", label: "Esperando", count: resumen?.esperando.total ?? null },
  ];
  const nFiltros = (stage !== "all" ? 1 : 0) + (soloPorVencer ? 1 : 0) + (soloAnuncios ? 1 : 0);
  function limpiarFiltros() {
    setStage("all");
    setSoloPorVencer(false);
    setSoloAnuncios(false);
  }
  // Con un solo canal encendido no hay bandejas que distinguir: ni marca en
  // los renglones ni filtro. La pantalla queda exactamente como antes de 014.
  const multiChannel = channels.length > 1;
  const enMensajes = onOpenMessage !== undefined && buscaEnMensajes(query);

  const stages = lista.etapas;
  const sinFiltros = filter === "all" && inbox === "all" && !query && nFiltros === 0;

  function clearQuery() {
    if (inputRef.current) inputRef.current.value = "";
    setQuery("");
    inputRef.current?.focus();
  }

  return (
    // 061 · D3 — El buscador en cápsula, aparte y arriba; debajo, la lista en
    // su tarjeta. En el teléfono va igual, sin el marco alrededor.
    <div className="flex h-full flex-col bg-background lg:gap-[var(--hueco)] lg:bg-transparent">
      <div className="px-4 pt-3 lg:p-0">
        <div className="flex items-center gap-2 rounded-full border border-border-strong bg-chip px-3.5 py-[7px] max-sm:py-0 shadow-sm transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft lg:tarjeta lg:rounded-full lg:border-transparent lg:px-4 lg:py-3">
          <Search className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
          <input
            ref={inputRef}
            placeholder={onOpenMessage ? "Buscar chats o mensajes…" : "Buscar por nombre o teléfono…"}
            aria-label="Buscar conversación"
            defaultValue=""
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-text-3 max-sm:h-11"
          />
          {query && (
            <button
              onClick={clearQuery}
              aria-label="Limpiar búsqueda"
              className="shrink-0 rounded-full p-0.5 text-text-3 hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col bg-background lg:tarjeta lg:overflow-hidden">
      <header className="border-b px-4 pb-3 pt-3.5">
        <div className="flex items-center gap-2">
          <h2 className="text-[17px] font-bold tracking-tight">Bandeja</h2>
          <span className="font-mono text-[12px] text-text-3">
            {resumen ? resumen.total : <SkeletonDato ancho="w-6" />}
          </span>
          {multiChannel && (
            <div className="ml-auto flex items-center gap-1">
              {channels.map((ch) => {
                const on = inbox === ch;
                return (
                  <button
                    key={ch}
                    onClick={() => setInbox(on ? "all" : ch)}
                    aria-pressed={on}
                    title={
                      on
                        ? "Ver todas las bandejas"
                        : `Ver solo ${CHANNEL_LABEL[ch]}`
                    }
                    className={cn(
                      "flex items-center gap-1 rounded-full border py-[3px] pl-[5px] pr-2 text-[11.5px] font-medium transition-colors",
                      FOCO_SEPARADO,
                      on
                        ? "border-brand bg-brand-veil text-foreground"
                        : "text-text-3 hover:bg-accent",
                      inbox !== "all" && !on && "opacity-45"
                    )}
                  >
                    <ChannelBadge
                      channel={ch}
                      className="h-[13px] w-[13px] rounded-[4px]"
                    />
                    {resumen ? (resumen.porCanal[ch] ?? 0) : <SkeletonDato ancho="w-4" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* 052 (enmienda) — «Todas | No leídas» y un solo botón «Filtrar»: la
          etapa, «Por vencer» y «De anuncios» viven en su menú, y lo elegido
          se ve abajo como etiquetas que se quitan con ✕. */}
      <div className="border-b px-4">
        {/* 077 — Con «Esperando» son tres pestañas: más juntas, y «Filtrar»
            queda en su icono para que quepa en el celular. */}
        <div className="flex items-center gap-2">
          <div role="tablist" aria-label="Qué conversaciones ver" className="flex min-w-0 items-center gap-3">
            {pestanas.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 py-2.5 max-sm:min-h-11 text-[13px] font-semibold transition-colors",
                  FOCO_SEPARADO,
                  filter === f.id
                    ? "border-brand text-foreground"
                    : "border-transparent text-text-3 hover:text-foreground"
                )}
              >
                {f.label}
                <span
                  data-pestana-count={f.id}
                  className={cn(
                    "font-mono text-[11px] font-medium",
                    f.id === "esperando" && (f.count ?? 0) > 0 ? "font-bold text-danger-text" : "text-text-3"
                  )}
                >
                  {f.count ?? <SkeletonDato ancho="w-5" />}
                </span>
              </button>
            ))}
          </div>

          <div ref={menuRef} className="relative ml-auto shrink-0">
            <button
              type="button"
              onClick={() => setMenuFiltros((v) => !v)}
              aria-expanded={menuFiltros}
              aria-haspopup="dialog"
              aria-label={nFiltros > 0 ? `Filtrar · ${nFiltros}` : "Filtrar"}
              title="Filtrar"
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-[12.5px] font-semibold transition-colors",
                FOCO_SEPARADO,
                nFiltros > 0 ? "text-brand-ink" : "text-text-2 hover:bg-subtle hover:text-foreground"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.9} />
              {nFiltros > 0 && `· ${nFiltros}`}
            </button>
            {menuFiltros && (
              <div
                role="dialog"
                aria-label="Filtros de la bandeja"
                className="absolute right-0 top-full z-30 mt-1 w-[min(280px,calc(100vw-2rem))] space-y-3 rounded-xl border border-border-strong bg-popover p-3 text-popover-foreground shadow-xl"
              >
                {stages.length > 0 && (
                  <label className="block space-y-1">
                    <span className="kicker text-text-3">Etapa</span>
                    <Select
                      value={stage}
                      onChange={(e) => setStage(e.target.value)}
                      aria-label="Filtrar por etapa del embudo"
                      size="chip"
                      variant="chip"
                      className="w-full"
                    >
                      <option value="all">Toda etapa</option>
                      {stages.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={soloPorVencer}
                    onChange={(e) => setSoloPorVencer(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span className="flex-1">Por vencer</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={soloAnuncios}
                    onChange={(e) => setSoloAnuncios(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span className="flex-1">De anuncios</span>
                </label>
                {nFiltros > 0 && (
                  <button
                    type="button"
                    onClick={limpiarFiltros}
                    className="block w-full text-right text-[12.5px] font-semibold text-brand-ink hover:underline"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {nFiltros > 0 && (
          <div className="flex flex-wrap gap-1.5 pb-2.5">
            {stage !== "all" && (
              <FiltroPuesto texto={`Etapa: ${stage}`} onQuitar={() => setStage("all")} />
            )}
            {soloPorVencer && (
              <FiltroPuesto texto="Por vencer" onQuitar={() => setSoloPorVencer(false)} />
            )}
            {soloAnuncios && (
              <FiltroPuesto texto="De anuncios" onQuitar={() => setSoloAnuncios(false)} />
            )}
          </div>
        )}
      </div>

      {saldos?.error && <AvisoSaldosSinLeer onReintentar={saldos.recargar} />}
      <div ref={scrollRef} onScroll={anotar} className="flex-1 overflow-y-auto [overflow-anchor:none]">
        {/* 079 — Desde 3 letras, los mensajes van en su propia sección, debajo:
            nunca filtran la lista de chats. */}
        {enMensajes && <TituloSeccion>Chats</TituloSeccion>}
        {lista.errorInicial && (loading || vieja) && (
          <div role="alert" className="p-6 text-center text-xs text-text-3">
            No se pudieron cargar los chats.{" "}
            <button type="button" className="font-semibold text-brand-ink underline" onClick={() => void lista.reconciliar()}>
              Reintentar
            </button>
          </div>
        )}
        {/* 113 — Con otra vista en camino, la anterior queda atenuada e inerte. */}
        <div inert={vieja} aria-busy={vieja} className={cn("transition-opacity", vieja && "opacity-50")}>
        {loading ? (
          esqueletoVisible ? <EsqueletoConversaciones texto="Cargando conversaciones…" /> : null
        ) : visible.length === 0 && sinFiltros && !vieja ? (
          <InboxEmptyState onSeeded={onSeeded} channels={channels} demoDisponible={demoDisponible} />
        ) : visible.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-3">
            {/* 028: un canal en el que nadie ha escrito no es una búsqueda fallida. */}
            {inbox !== "all" && !query && filter === "all" && nFiltros === 0 && resumen && !resumen.porCanal[inbox]
              ? `Nadie ha escrito por ${CHANNEL_LABEL[inbox]} todavía.`
              : filter === "esperando"
                ? "Nadie espera a una persona ahora mismo."
                : "Sin resultados para este filtro."}
          </p>
        ) : (
          <ul data-lista-chats>
            {visible.map((c) => {
              const unread = c.unreadCount > 0;
              const active = selectedId === c.id;
              const minutos = estaEsperando(c, ahora) ? minutosDeEspera(c.espera!.desde, ahora) : null;
              return (
                <li key={c.id} data-chat={c.id} className="group relative border-b border-border">
                  <button
                    onClick={() => {
                      if (c.unreadCount > 0) marcarLeidoEnResumen(c.id, c.unreadCount);
                      onSelect(c.id);
                    }}
                    // 055 — Cuál está abierta, para Alt+J/K y los lectores de pantalla.
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-[11px] px-4 py-[var(--row-py)] text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      active ? "bg-[var(--bg-active)]" : "hover:bg-row-hover"
                    )}
                  >
                    <span className="relative shrink-0">
                      <ContactAvatar name={c.contact.name} seed={c.contact.id} size="lg" />
                      {c.windowOpen && (
                        <span className="absolute bottom-0 right-0 h-[11px] w-[11px] rounded-full border-[2.5px] border-background bg-success" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {multiChannel && <ChannelBadge channel={c.channel} />}
                          <span
                            className={cn(
                              "truncate text-sm",
                              unread ? "font-semibold" : "font-medium"
                            )}
                          >
                            {c.contact.name}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "flex shrink-0 items-center gap-1 font-mono text-[10.5px] tracking-[0.02em]",
                            unread ? "font-semibold text-brand-ink" : "text-text-3"
                          )}
                        >
                          <PinMark pinned={Boolean(c.pinnedAt)} />
                          {formatTime(c.lastMessageAt, { zona })}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[13px]",
                            unread ? "font-medium text-text-2" : "text-text-3"
                          )}
                        >
                          {(() => {
                            // 051 — Como WhatsApp: lo que quedó a medias se ve.
                            const borrador = leerBorrador("responder", c.id);
                            return borrador ? (
                              <>
                                <span className="font-semibold text-brand-ink">Borrador:</span>{" "}
                                {borrador.replace(/\s+/g, " ")}
                              </>
                            ) : (
                              previewText(c.preview)
                            );
                          })()}
                        </span>
                        {unread && (
                          <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[10.5px] font-semibold text-brand-fg">
                            {c.unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {!c.isTest && <ChipDeuda pedidos={saldos?.porContacto[c.contact.id]} />}
                        {c.stageName && (
                          <Chip
                            puntoColor={STAGE_DOT[c.stageName] ?? STAGE_DOT_FALLBACK}
                          >
                            {c.stageName}
                          </Chip>
                        )}
                        {porVencer(c) && (
                          // 052 — Pasada la ventana, solo con plantilla: se avisa antes.
                          <span
                            data-vence
                            className="inline-flex items-center gap-1 rounded-full border border-warning-soft bg-warning-tint px-2 py-0.5 text-[11px] font-semibold text-warning-text"
                          >
                            <Clock3 className="h-3 w-3" strokeWidth={1.8} />
                            {etiquetaVence(c.windowRemainingMs)}
                          </span>
                        )}
                        {minutos !== null ? (
                          // 077 — Espera a una persona: cuánto lleva, con color.
                          <span
                            data-espera={minutos}
                            title="Espera a una persona desde su primer mensaje sin respuesta"
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                              COLOR_NIVEL[nivelDeEspera(minutos)]
                            )}
                          >
                            <Hourglass className="h-3 w-3" strokeWidth={1.8} />
                            Espera · {textoMinutos(minutos)}
                          </span>
                        ) : (
                          agenteIa &&
                          c.handoffAt && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-warning-soft bg-warning-tint px-2 py-0.5 text-[11px] text-warning-text">
                              <UserRound className="h-3 w-3" strokeWidth={1.7} />
                              Atención humana
                            </span>
                          )
                        )}
                        {c.anuncio && (
                          <span
                            className="inline-flex min-w-0 items-center gap-1 rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11px] text-info-text"
                            title={titularDeOrigen(c.anuncio.headline, c.anuncio.sourceType)}
                          >
                            <Megaphone className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                            <span className="truncate">
                              {etiquetaDeOrigen(c.anuncio.sourceType)}
                              {c.anuncio.headline ? ` · ${c.anuncio.headline}` : ""}
                            </span>
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                  {onTogglePin && (
                    <PinRowButton pinned={Boolean(c.pinnedAt)} onToggle={() => onTogglePin(c)} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!loading && visible.length > 0 && (
          <div ref={finRef} data-fin-lista className="px-4 py-3 text-center text-xs text-text-3">
            {lista.errorMas ? (
              <span role="alert">
                No se pudieron cargar más chats.{" "}
                <button type="button" className="font-semibold text-brand-ink underline" onClick={() => void lista.cargarMas()}>
                  Reintentar
                </button>
              </span>
            ) : lista.hayMas ? (
              <Button size="sm" variant="ghost" disabled={lista.cargandoMas} onClick={() => void lista.cargarMas()}>
                {lista.cargandoMas ? "Cargando…" : "Cargar más chats"}
              </Button>
            ) : (
              "No hay más chats"
            )}
          </div>
        )}
        </div>
        {enMensajes && (
          <ResultadosMensajes query={query} multiChannel={multiChannel} onOpen={onOpenMessage!} />
        )}
      </div>
      </div>
    </div>
  );
}

/** Primera carga de la lista de chats: avatar y dos líneas por fila (misma altura que la real). */
function EsqueletoConversaciones({ texto }: { texto: string }) {
  return (
    <SkeletonRegion texto={texto} className="divide-y divide-border">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-start gap-[11px] px-4 py-3.5">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-2.5 w-10" />
            </div>
            <Skeleton className="h-3 w-full max-w-[220px]" />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** 052 (enmienda) — Un filtro puesto desde «Filtrar», con su ✕ para quitarlo. */
function FiltroPuesto({ texto, onQuitar }: { texto: string; onQuitar: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand-soft bg-brand-tint py-0.5 pl-2.5 pr-1 text-[12px] font-semibold text-brand-text">
      {texto}
      <button
        type="button"
        onClick={onQuitar}
        aria-label={`Quitar filtro ${texto}`}
        className="rounded-full p-0.5 hover:bg-brand-soft"
      >
        <X className="h-3 w-3" strokeWidth={2.2} />
      </button>
    </span>
  );
}
