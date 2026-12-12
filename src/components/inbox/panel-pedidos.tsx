"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  avisoRepetir, filtrosPorDefecto, guardarFiltrosTexto, leerFiltros, lineasParaRepetir,
  folioPedido, idAperturaDirecta, type FiltrosPedidos, type FiltroHistorial,
} from "@/lib/pedidos-ui";
import { DEFAULT_CURRENCY } from "@/lib/money";
import { PanelPedidosLista } from "./panel-pedidos-lista";
import { PanelPedidosDetalle } from "./panel-pedidos-detalle";
import { PanelPedidosHistorial, TAMANO_PAGINA_HISTORIAL } from "./panel-pedidos-historial";
import { PanelPedidosNuevo } from "./panel-pedidos-nuevo";
import { leerError, type ArticuloPedidoDto, type PedidoPanelDto } from "./panel-pedidos-partes";

const CLAVE_FILTROS = "panel-pedidos-filtros";
const TEXTO_PRUEBA = "Las conversaciones de prueba no crean pedidos.";

type Vista =
  | { tipo: "lista" }
  | { tipo: "detalle"; id: string; origen: "lista" | "historial" }
  | { tipo: "historial" }
  | { tipo: "nuevo" };

/**
 * Pestaña «Pedidos» del panel del contacto: lista → detalle, historial y
 * «Nuevo pedido», todo dentro del panel. La lista de pedidos la carga el
 * panel (así comparte la relectura por eventos); aquí se pide recargarla.
 */
export function PanelPedidos({
  contactId, conversationId, pedidos, cargado, onRecargar, moneda, puedeCrear = true, solicitud,
}: {
  contactId: string;
  conversationId: string;
  /** Moneda de la organización (la que usa el servidor al crear el borrador). */
  moneda?: string | null;
  /** false en una conversación de prueba: no se ofrece «Nuevo pedido». */
  puedeCrear?: boolean;
  /** Pide abrir un pedido (`id`) o la lista (`id: null`); `n` crece con cada petición. */
  solicitud?: { id: string | null; n: number; historial?: boolean; nuevo?: boolean } | null;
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

  // Petición desde «Pedidos actuales» de Detalles: abrir un pedido (o la lista).
  useEffect(() => {
    if (!solicitud || solicitud.n === solicitudAtendida.current) return;
    solicitudAtendida.current = solicitud.n;
    navegado.current = true;
    setAviso("");
    setVista(
      solicitud.nuevo && puedeCrear ? { tipo: "nuevo" }
      : solicitud.historial ? { tipo: "historial" }
      : solicitud.id ? { tipo: "detalle", id: solicitud.id, origen: "lista" }
      : { tipo: "lista" }
    );
  }, [solicitud, puedeCrear]);

  /** Cualquier cambio de vista hecho por la persona frena la apertura directa. */
  function ir(v: Vista) { navegado.current = true; setVista(v); }

  /** Siempre fresco: un artículo editado o agotado en otra pantalla no queda viejo. */
  const cargarCatalogo = useCallback(async (): Promise<ArticuloPedidoDto[] | null> => {
    const r = await fetch("/api/inventory").catch(() => null);
    if (!r?.ok) return null;
    const data = await r.json() as { items: ArticuloPedidoDto[] };
    return data.items.filter((i) => i.active);
  }, []);

  async function repetir(id: string) {
    setRepitiendo(true); setAviso("");
    try {
      const [rd, catalogo] = await Promise.all([
        fetch(`/api/orders/${encodeURIComponent(id)}`).catch(() => null),
        cargarCatalogo(),
      ]);
      if (!rd?.ok || !catalogo) { setAviso("No se pudo repetir el pedido. Vuelve a intentar."); return; }
      const { lines } = await rd.json() as { lines: { inventoryItemId: string; name: string; quantity: number }[] };
      const r = lineasParaRepetir(lines, catalogo.map((a) => ({ id: a.id, name: a.name, stock: a.stock, active: a.active })));
      if (r.lines.length === 0) { setAviso(avisoRepetir(r) || "No hay artículos disponibles para repetir."); return; }
      const rc = await fetch("/api/orders", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ contactId, conversationId, lines: r.lines }),
      }).catch(() => null);
      if (!rc?.ok) {
        const { code } = await leerError(rc);
        setAviso(code === "sandbox_violation" ? TEXTO_PRUEBA : "No se pudo crear el borrador. Vuelve a intentar.");
        return;
      }
      const { order } = await rc.json() as { order: { id: string } };
      const extra = avisoRepetir(r);
      setAviso(`Borrador ${folioPedido(order.id)} creado${extra ? `. ${extra}` : "."}`);
      await onRecargar();
      ir({ tipo: "detalle", id: order.id, origen: "lista" });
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
      {vista.tipo === "nuevo" && puedeCrear && (
        <PanelPedidosNuevo
          contactId={contactId} conversationId={conversationId} cargarCatalogo={cargarCatalogo}
          moneda={moneda ?? pedidos[0]?.currency ?? DEFAULT_CURRENCY}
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
          key={vista.id}
          id={vista.id}
          estadoLista={pedidos.find((p) => p.id === vista.id)?.status}
          origen={vista.origen}
          // Volver limpia el origen: «← Pedidos» nunca regresa a un historial ya cerrado.
          onVolver={() => (vista.origen === "historial" ? ir({ tipo: "historial" }) : irLista())}
          onCambio={() => void onRecargar()}
          onAviso={setAviso}
          onRepetir={(id) => void repetir(id)}
          ocupadoGlobal={repitiendo}
          cargarCatalogo={cargarCatalogo}
        />
      )}
    </div>
  );
}
