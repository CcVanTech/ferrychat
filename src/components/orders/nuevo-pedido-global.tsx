"use client";

import { useCallback, useEffect, useState } from "react";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { PanelPedidosNuevo } from "@/components/inbox/panel-pedidos-nuevo";
import type { ArticuloPedidoDto } from "@/components/inbox/panel-pedidos-partes";
import { SelectorCliente, type ClienteElegido } from "./selector-cliente";

/**
 * 080 — «Nuevo pedido» desde la pantalla Pedidos: primero se elige o registra
 * al cliente y después aparece el MISMO formulario de la Bandeja
 * (`PanelPedidosNuevo`), sin conversación. Con `cliente` preseleccionado salta
 * el primer paso (así lo usa Contactos).
 */
export function NuevoPedidoGlobal({
  moneda, clienteInicial = null, onCreado, onCerrar,
}: {
  /** Moneda de la organización: la misma con la que el servidor guarda el pedido. */
  moneda: string;
  clienteInicial?: ClienteElegido | null;
  onCreado: (id: string) => void;
  onCerrar: () => void;
}) {
  const [cliente, setCliente] = useState<ClienteElegido | null>(clienteInicial);

  // Una carga del catálogo por apertura: se descarta al montar para que un
  // artículo editado en otra pantalla no llegue viejo.
  useEffect(() => { cacheCatalogoPedidos.invalidar(); }, []);
  const cargarCatalogo = useCallback(
    (): Promise<ArticuloPedidoDto[] | null> => cacheCatalogoPedidos.obtener(), []);

  if (!cliente) return <SelectorCliente onElegir={setCliente} onCancelar={onCerrar} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="shrink-0 truncate border-b bg-subtle px-4 py-2 text-xs text-text-2">
        Cliente: <strong className="font-semibold text-foreground">{cliente.name}</strong>
      </p>
      <PanelPedidosNuevo
        contactId={cliente.id}
        moneda={moneda}
        cargarCatalogo={cargarCatalogo}
        onCancelar={() => (clienteInicial ? onCerrar() : setCliente(null))}
        onCreado={(id) => { cacheCatalogoPedidos.invalidar(); onCreado(id); }}
      />
    </div>
  );
}
