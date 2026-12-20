"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cachePedidosDe } from "@/lib/cache-pedidos";
import { Button } from "@/components/ui/button";
import { PanelPedidos } from "@/components/inbox/panel-pedidos";
import type { PedidoPanelDto } from "@/components/inbox/panel-pedidos-partes";
import type { SaldoPendienteDto } from "@/components/orders/alerta-saldos";

/**
 * 080 — Pedidos de UN contacto fuera de la Bandeja (panel de Contactos): lista →
 * detalle → historial → «Nuevo pedido», con las mismas vistas que la pestaña
 * «Pedidos» del panel de la conversación (`PanelPedidos`). La diferencia es de
 * dónde sale el contexto: aquí no hay conversación, así que el pedido nace sin
 * chat aunque el contacto tenga uno.
 */
export function PedidosDeContacto({
  contactId, solicitud, onCambio,
}: {
  contactId: string;
  /** Pide abrir «Nuevo pedido» (o la lista); `n` crece con cada petición. */
  solicitud?: { id: string | null; n: number; historial?: boolean; nuevo?: boolean } | null;
  /** Un pedido cambió (para que quien aloja refresque lo suyo, p. ej. el conteo). */
  onCambio?: () => void;
}) {
  const [estado, setEstado] = useState<{ contactId: string; lista: PedidoPanelDto[]; moneda: string | null; saldos: SaldoPendienteDto[] } | null>(null);
  const [fallo, setFallo] = useState(false);
  const secuencia = useRef({ pedida: 0, aplicada: 0 });

  const cargar = useCallback(async (fresco = true) => {
    const numero = ++secuencia.current.pedida;
    const cache = cachePedidosDe(contactId);
    if (fresco) cache.invalidar();
    // Los saldos viajan con la lista: así la alerta es la misma que en la Bandeja.
    const [data, saldos] = await Promise.all([
      cache.obtener(),
      fetch(`/api/orders/pending-balances?contactId=${encodeURIComponent(contactId)}`)
        .then(async (r) => r.ok ? (await r.json() as { orders: SaldoPendienteDto[] }).orders : [])
        .catch(() => []),
    ]);
    if (numero < secuencia.current.aplicada) return;
    if (!data) { setFallo(true); return; }
    secuencia.current.aplicada = numero;
    setFallo(false);
    setEstado({ contactId, lista: data.orders, moneda: data.currency ?? null, saldos });
  }, [contactId]);

  useEffect(() => { void cargar(true); }, [cargar]);

  const vigente = estado?.contactId === contactId ? estado : null;
  if (fallo && !vigente) {
    return (
      <div className="px-4 py-6 text-sm text-text-2">
        <p role="alert">No se pudieron cargar los pedidos.</p>
        <Button variant="outline" className="mt-3 h-11" onClick={() => void cargar(true)}>Reintentar</Button>
      </div>
    );
  }
  return (
    <PanelPedidos
      key={contactId}
      contactId={contactId}
      pedidos={vigente?.lista ?? []}
      cargado={vigente !== null}
      moneda={vigente?.moneda ?? null}
      saldos={vigente?.saldos ?? []}
      solicitud={solicitud}
      onRecargar={async () => { await cargar(true); onCambio?.(); }}
    />
  );
}
