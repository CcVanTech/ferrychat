"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  filtrosPorDefecto, guardarFiltrosTexto, leerFiltros,
  folioPedido, idAperturaDirecta, type FiltrosPedidos, type FiltroHistorial,
} from "@/lib/pedidos-ui";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { Button } from "@/components/ui/button";
import { PanelPedidosLista } from "./panel-pedidos-lista";
import { PanelPedidosDetalle } from "./panel-pedidos-detalle";
import { PanelPedidosHistorial, TAMANO_PAGINA_HISTORIAL } from "./panel-pedidos-historial";
import { PanelPedidosNuevo } from "./panel-pedidos-nuevo";
import { repetirPedido } from "@/components/orders/repetir-pedido";
import type { RegistroPedidoAbierto } from "@/lib/pedido-abierto-menu";
import type { ArticuloPedidoDto, PedidoPanelDto } from "./panel-pedidos-partes";

const CLAVE_FILTROS = "panel-pedidos-filtros";

type Vista =
  | { tipo: "lista" }
  | { tipo: "detalle"; id: string; origen: "lista" | "historial"; pestana?: "cobro"; n?: number }
  | { tipo: "historial" }
  | { tipo: "nuevo" };

/**
 * Pestaña «Pedidos» del panel del contacto: lista → detalle, historial y
 * «Nuevo pedido», todo dentro del panel. La lista de pedidos la carga el
 * panel (así comparte la relectura por eventos); aquí se pide recargarla.
 */
export function PanelPedidos({
  vista: vistaFija, onVista, contactId, conversationId, pedidos, cargado, onRecargar: onRecargarLista, moneda, puedeCrear = true, solicitud, onPedidoAbierto,
}: {
  /** Pestaña del panel de la Bandeja (Pedido, Entrega o Cobro). */
  vista?: "pedido" | "entrega" | "cobro";
  onVista?: (v: "pedido" | "entrega" | "cobro") => void;
  contactId: string;
  /**
   * Conversación a la que se liga el pedido (Bandeja). Ausente en Pedidos y
   * Contactos: ahí el pedido nace sin chat, aunque el contacto tenga uno.
   */
  conversationId?: string;
  /** Moneda de la organización (la que usa el servidor al crear el borrador). */
  moneda?: string | null;
  /** false en una conversación de prueba: no se ofrece «Nuevo pedido». */
  puedeCrear?: boolean;
  /** Pide abrir un pedido (`id`) o la lista (`id: null`); `n` crece con cada petición. */
  solicitud?: { id: string | null; n: number; historial?: boolean; nuevo?: boolean; cobro?: boolean } | null;
  /** Registro del pedido abierto para el menú ⋮ del panel (null al cerrarse o dejar de ser cancelable). */
  onPedidoAbierto?: (r: RegistroPedidoAbierto | null) => void;
  pedidos: PedidoPanelDto[];
  cargado: boolean;
  onRecargar: () => Promise<void> | void;
}) {
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });
  const [filtros, setFiltros] = useState<FiltrosPedidos>(filtrosPorDefecto);
  const [histAbiertos, setHistAbiertos] = useState<ReadonlySet<string>>(new Set());
  const [histFiltro, setHistFiltro] = useState<FiltroHistorial>("todos");
  const [histVisibles, setHistVisibles] = useState(TAMANO_PAGINA_HISTORIAL);
  const [aviso, setAviso] = useState("");
  const [repitiendo, setRepitiendo] = useState(false);
  const filtrosLeidos = useRef(false);
  const navegado = useRef(false);
  const solicitudAtendida = useRef(0);

  // Filtros guardados por pestaña del navegador; se leen tras montar.
  useEffect(() => {
    try { setFiltros(leerFiltros(sessionStorage.getItem(CLAVE_FILTROS))); } catch { /* sin storage */ }
    filtrosLeidos.current = true;
  }, []);
  function cambiarFiltros(f: FiltrosPedidos) {
    setFiltros(f);
    try { sessionStorage.setItem(CLAVE_FILTROS, guardarFiltrosTexto(f)); } catch { /* modo privado */ }
  }

  // Con exactamente 1 pedido en curso, la pestaña abre directo su detalle. Se
  // reevalúa cuando cambian los datos, salvo que la persona ya navegó a mano.
  useEffect(() => {
    if (!cargado) return;
    const unico = idAperturaDirecta(pedidos, navegado.current);
    if (unico) setVista((v) => (v.tipo === "lista" ? { tipo: "detalle", id: unico, origen: "lista" } : v));
  }, [cargado, pedidos]);

  // En la Bandeja las pestañas muestran directamente el pedido en curso.
  useEffect(() => {
    if (!vistaFija || !cargado || navegado.current) return;
    const actual = pedidos.find((p) => p.status !== "cancelado" && p.status !== "entregado")
      ?? pedidos.find((p) => p.status !== "cancelado");
    if (actual) setVista((v) => (v.tipo === "lista" ? { tipo: "detalle", id: actual.id, origen: "lista" } : v));
  }, [vistaFija, cargado, pedidos]);

  // Petición desde «Pedidos actuales» de Detalles: abrir un pedido (o la lista).
  useEffect(() => {
    if (!solicitud || solicitud.n === solicitudAtendida.current) return;
    solicitudAtendida.current = solicitud.n;
    navegado.current = true;
    setAviso("");
    setVista(
      solicitud.nuevo && puedeCrear ? { tipo: "nuevo" }
      : solicitud.historial ? { tipo: "historial" }
      : solicitud.id ? {
          tipo: "detalle", id: solicitud.id, origen: "lista",
          ...(solicitud.cobro ? { pestana: "cobro" as const, n: solicitud.n } : {}),
        }
      : { tipo: "lista" }
    );
  }, [solicitud, puedeCrear]);

  /** Cualquier cambio de vista hecho por la persona frena la apertura directa. */
  function ir(v: Vista) { navegado.current = true; setVista(v); }

  // Una sola carga del catálogo por montaje del panel: se descarta al montar
  // (un artículo editado en otra pantalla no llega viejo) y vale 60 s o hasta
  // que un pedido cambie. Las vistas que la piden a la vez comparten la petición.
  useEffect(() => { cacheCatalogoPedidos.invalidar(); }, []);
  const cargarCatalogo = useCallback(
    (): Promise<ArticuloPedidoDto[] | null> => cacheCatalogoPedidos.obtener(), []);

  /** Un pedido cambió: el stock pudo moverse, así que el catálogo vuelve a pedirse. */
  const onRecargar = useCallback(async () => {
    cacheCatalogoPedidos.invalidar();
    await onRecargarLista();
  }, [onRecargarLista]);

  async function repetir(id: string) {
    setRepitiendo(true); setAviso("");
    try {
      const r = await repetirPedido({ id, contactId, conversationId, cargarCatalogo });
      setAviso(r.aviso);
      if (!r.ok) return;
      await onRecargar();
      ir({ tipo: "detalle", id: r.id, origen: "lista" });
    } finally {
      setRepitiendo(false);
    }
  }

  /** «Reabrir como borrador» desde el historial: el cancelado vuelve a borrador y se abre. */
  async function reabrir(id: string): Promise<boolean> {
    setAviso("");
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "borrador" }),
    }).catch(() => null);
    if (!r?.ok) { setAviso("No se pudo reabrir el pedido. Revisa su estado y vuelve a intentar."); return false; }
    setAviso("Pedido reabierto como borrador.");
    await onRecargar();
    ir({ tipo: "detalle", id, origen: "lista" });
    return true;
  }

  function alternarFila(id: string) {
    setHistAbiertos((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id); else s.add(id);
      return s;
    });
  }

  const irLista = () => { setAviso(""); ir({ tipo: "lista" }); };
  // La moneda sale de la organización (la que el servidor usa al guardar), o del
  // último pedido; nunca se inventa una: sin ella no se ofrece el formulario.
  const monedaNuevo = moneda ?? pedidos[0]?.currency ?? null;

  // Columna de altura completa: el detalle fija su cabecera y su pie y desplaza
  // solo el medio; el resto de vistas se desplazan enteras en su contenedor.
  const claseScroll = "min-h-0 flex-1 overflow-y-auto";
  return (
    <div className="flex h-full min-h-0 flex-col">
      {aviso && <p role="status" className="shrink-0 border-b bg-subtle px-4 py-2 text-xs text-text-2">{aviso}</p>}
      {(vista.tipo === "lista" || vista.tipo === "historial") && <div className={claseScroll}>
      {vista.tipo === "lista" && (
        <PanelPedidosLista
          pedidos={pedidos} cargado={cargado} filtros={filtros} onFiltros={cambiarFiltros}
          puedeCrear={puedeCrear}
          onAbrir={(id) => ir({ tipo: "detalle", id, origen: "lista" })}
          onNuevo={() => { setAviso(""); ir({ tipo: "nuevo" }); }}
          onHistorial={() => ir({ tipo: "historial" })}
        />
      )}
      {vista.tipo === "historial" && (
        <PanelPedidosHistorial
          pedidos={pedidos} filtro={histFiltro} onFiltro={(f) => { setHistFiltro(f); setHistVisibles(TAMANO_PAGINA_HISTORIAL); }}
          abiertos={histAbiertos} onAlternar={alternarFila}
          visibles={histVisibles} onMas={() => setHistVisibles((n) => n + TAMANO_PAGINA_HISTORIAL)}
          onVolver={irLista}
          onVer={(id) => ir({ tipo: "detalle", id, origen: "historial" })}
          onRepetir={(id) => void repetir(id)} onReabrir={reabrir} ocupado={repitiendo}
        />
      )}
      </div>}
      {vista.tipo === "nuevo" && puedeCrear && !cargado && (
        <p role="status" className="px-4 py-6 text-sm text-text-3">Cargando pedidos…</p>
      )}
      {vista.tipo === "nuevo" && puedeCrear && cargado && !monedaNuevo && (
        <div className="px-4 py-6 text-sm text-text-2">
          <p role="alert">No se pudo determinar la moneda del negocio. Recarga la página e intenta de nuevo.</p>
          <Button variant="outline" className="mt-3 h-11" onClick={irLista}>Volver a la lista</Button>
        </div>
      )}
      {vista.tipo === "nuevo" && puedeCrear && cargado && monedaNuevo && (
        <PanelPedidosNuevo
          contactId={contactId} conversationId={conversationId} cargarCatalogo={cargarCatalogo}
          moneda={monedaNuevo}
          onCancelar={irLista}
          onCreado={async (id) => {
            setAviso(`Borrador creado: ${folioPedido(id)}`);
            await onRecargar();
            ir({ tipo: "detalle", id, origen: "lista" });
          }}
        />
      )}
      {vista.tipo === "detalle" && (
        <PanelPedidosDetalle
          key={`${vista.id}-${vista.n ?? 0}`}
          id={vista.id}
          vistaInicial={vista.pestana}
          vistaFija={vistaFija}
          onVista={onVista}
          estadoLista={pedidos.find((p) => p.id === vista.id)?.status}
          origen={vista.origen}
          // Volver limpia el origen: «← Pedidos» nunca regresa a un historial ya cerrado.
          onVolver={() => (vista.origen === "historial" ? ir({ tipo: "historial" }) : irLista())}
          onCambio={() => void onRecargar()}
          onAviso={setAviso}
          onRepetir={(id) => void repetir(id)}
          ocupadoGlobal={repitiendo}
          cargarCatalogo={cargarCatalogo}
          onRegistroMenu={(r) => onPedidoAbierto?.(r ? { ...r, contactId } : null)}
        />
      )}
    </div>
  );
}
