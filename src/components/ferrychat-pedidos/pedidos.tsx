"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { PanelPedidosDetalle } from "@/components/inbox/panel-pedidos-detalle";
import type { ArticuloPedidoDto } from "@/components/inbox/panel-pedidos-partes";
import { NuevoPedidoGlobal } from "@/components/orders/nuevo-pedido-global";
import { repetirPedido } from "@/components/orders/repetir-pedido";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { folioPedido } from "@/lib/pedidos-ui";
import { cn } from "@/lib/utils";
import { Envios } from "./envios";
import { EnvioPedido } from "./envio-pedido";
import { Lista } from "./lista";
import { Impresion, useAjustesEtiqueta, type DatosEtiqueta } from "./etiquetas";

export type Pedido = {
  id: string; contactId: string; contactName: string; contactPhone: string | null; conversationId: string | null;
  status: string; deliveryType: string; deliveryAddress: string | null; note: string | null;
  currency: string; totalMinor: number; paidMinor: number; createdAt: string;
  shipDate: string | null; shipmentState: string | null;
};

const PESTANAS = [["pedidos", "Pedidos"], ["envios", "Envíos y etiquetas"]] as const;

/** Pedidos y Envíos como la maqueta: lista, despacho por día y etiquetas. */
export function Pedidos({ negocio }: { negocio: string }) {
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number][0]>("pedidos");
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [moneda, setMoneda] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [nuevo, setNuevo] = useState(false);
  const [imprimiendo, setImprimiendo] = useState<{ etiquetas: DatosEtiqueta[]; salto: number } | null>(null);
  const [ajustes, setAjustes] = useAjustesEtiqueta(negocio);
  const { id: abierto, abrir, cerrar, retorno } = useDetalleHash("pedido");

  const cargar = useCallback(async () => {
    const r = await fetch("/api/orders?limit=500").catch(() => null);
    if (!r?.ok) { setAviso("No se pudieron cargar los pedidos."); return; }
    const d = (await r.json()) as { orders: Pedido[]; currency?: string };
    setPedidos(d.orders);
    setMoneda(d.currency ?? null);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const catalogo = useCallback((): Promise<ArticuloPedidoDto[] | null> => cacheCatalogoPedidos.obtener(), []);
  useEffect(() => { if (abierto) cacheCatalogoPedidos.invalidar(); }, [abierto]);
  const alCambiar = useCallback(() => { cacheCatalogoPedidos.invalidar(); void cargar(); }, [cargar]);

  async function repetir(id: string) {
    const origen = pedidos?.find((p) => p.id === id);
    if (!origen) return;
    const r = await repetirPedido({ id, contactId: origen.contactId, cargarCatalogo: catalogo });
    setAviso(r.aviso);
    if (!r.ok) return;
    await cargar();
    abrir(r.id);
  }

  const actual = useMemo(() => pedidos?.find((p) => p.id === abierto) ?? null, [pedidos, abierto]);
  const imprimir = (etiquetas: DatosEtiqueta[], salto = 0) => setImprimiendo({ etiquetas, salto });

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div role="tablist" aria-label="Secciones de pedidos" className="flex shrink-0 border-b">
        {PESTANAS.map(([id, etiqueta]) => (
          <button
            key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)}
            className={cn(
              "h-12 flex-1 border-b-[3px] text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              pestana === id ? "border-brand text-brand-ink" : "border-transparent text-text-2 hover:text-foreground"
            )}
          >
            {etiqueta}
          </button>
        ))}
      </div>
      {aviso && <p role="status" className="shrink-0 border-b bg-subtle px-4 py-2 text-[13px] text-text-2">{aviso}</p>}
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-4">
        {!pedidos && <p role="status" className="text-sm text-text-3">Cargando pedidos…</p>}
        {pedidos && pestana === "pedidos" && (
          <Lista pedidos={pedidos} onAbrir={(id, el) => abrir(id, el)} onRepetir={(id) => void repetir(id)} onNuevo={() => setNuevo(true)} puedeCrear={moneda !== null} />
        )}
        {pedidos && pestana === "envios" && (
          <Envios pedidos={pedidos} ajustes={ajustes} onAjustes={setAjustes} onAbrir={(id) => abrir(id)} onCambio={cargar} onImprimir={imprimir} onAviso={setAviso} />
        )}
      </div>
      <CajonDetalle abierto={Boolean(abierto) && !nuevo} kicker="Pedido" titulo="Pedido" onCerrar={cerrar} retorno={retorno} sinCabecera sinDesplazamiento>
        {abierto && (
          <PanelPedidosDetalle
            key={abierto}
            id={abierto}
            estadoLista={actual?.status}
            origen="lista"
            onVolver={cerrar}
            onCambio={alCambiar}
            onAviso={setAviso}
            onRepetir={(id) => void repetir(id)}
            ocupadoGlobal={false}
            cargarCatalogo={catalogo}
            extras={actual && (
              <EnvioPedido
                pedido={actual} onCambio={cargar} onAviso={setAviso}
                onEtiqueta={() => imprimir([{
                  id: actual.id, folio: folioPedido(actual.id), nombre: actual.contactName,
                  telefono: actual.contactPhone, direccion: actual.deliveryAddress,
                  saldoMinor: Math.max(0, actual.totalMinor - actual.paidMinor), currency: actual.currency, fragil: false,
                }])}
              />
            )}
          />
        )}
      </CajonDetalle>
      <CajonDetalle abierto={nuevo && moneda !== null} kicker="Nuevo pedido" titulo="Nuevo pedido" onCerrar={() => setNuevo(false)} retorno={retorno} sinCabecera sinDesplazamiento>
        {moneda !== null && (
          <NuevoPedidoGlobal moneda={moneda} onCerrar={() => setNuevo(false)} onCreado={async (id) => { setNuevo(false); setAviso(`Borrador creado: ${id}`); await cargar(); abrir(id); }} />
        )}
      </CajonDetalle>
      {imprimiendo && <Impresion etiquetas={imprimiendo.etiquetas} ajustes={ajustes} salto={imprimiendo.salto} onTerminado={() => setImprimiendo(null)} />}
    </div>
  );
}
