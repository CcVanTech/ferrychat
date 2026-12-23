"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AVISO_PEDIDO_AJENO, AVISO_PEDIDO_SIN_LEER, escribirUrlDeBandeja, hashEsDePedido, pedidoDeHash, pedidoVisible,
} from "@/lib/url-bandeja";

/**
 * 103 — El pedido del panel de la Bandeja, reflejado en `#pedido=…`.
 *
 * Con `activo` en false (sin `PEDIDOS`) no lee ni escribe nada. El pedido de la
 * dirección se comprueba contra el servidor ANTES de mostrarlo: uno de otro
 * contacto no se asoma en esta conversación.
 */
export function usePedidoUrl({
  activo, contactId, pestana, panelAbierto, onPedir, onAbrir,
}: {
  activo: boolean;
  contactId: string;
  pestana: string;
  panelAbierto: boolean;
  /** La dirección pide un pedido: abrir el panel y la pestaña (sin guardar preferencias). */
  onPedir: () => void;
  /** Qué mostrar: un pedido, o la lista (`null`), con un aviso opcional. */
  onAbrir: (id: string | null, aviso?: string) => void;
}) {
  const [detalle, setDetalle] = useState<string | null>(null);
  /** El pedido de la dirección que aún se está comprobando. Mientras, no se escribe. */
  const pendiente = useRef<AbortController | null>(null);
  const detalleRef = useRef(detalle);
  detalleRef.current = detalle;
  const llamadas = useRef({ onPedir, onAbrir });
  llamadas.current = { onPedir, onAbrir };

  /** La persona navegó: lo que la dirección había pedido ya no salta. */
  const cancelar = useCallback(() => {
    pendiente.current?.abort();
    pendiente.current = null;
  }, []);

  useEffect(() => {
    if (!activo) return;
    const leer = (alCambiar: boolean) => {
      cancelar();
      const hash = window.location.hash;
      const id = pedidoDeHash(hash);
      if (!id) {
        if (hashEsDePedido(hash)) escribirUrlDeBandeja({ pedido: null });
        // Borrar el hash a mano con un detalle a la vista devuelve a la lista.
        if (alCambiar && detalleRef.current) llamadas.current.onAbrir(null);
        return;
      }
      if (alCambiar && id === detalleRef.current) {
        llamadas.current.onPedir();
        return;
      }
      const control = new AbortController();
      pendiente.current = control;
      llamadas.current.onPedir();
      llamadas.current.onAbrir(null);
      void (async () => {
        let aviso: string | null = AVISO_PEDIDO_SIN_LEER;
        try {
          const r = await fetch(`/api/orders/${encodeURIComponent(id)}`, { cache: "no-store", signal: control.signal });
          if (r.status === 404) aviso = AVISO_PEDIDO_AJENO;
          else if (r.ok) {
            const data = (await r.json()) as { order?: { contactId?: string } };
            aviso = data.order?.contactId === contactId ? null : AVISO_PEDIDO_AJENO;
          }
        } catch { /* sin conexión, o cancelada */ }
        if (control.signal.aborted) return;
        pendiente.current = null;
        if (aviso) escribirUrlDeBandeja({ pedido: null });
        llamadas.current.onAbrir(aviso ? null : id, aviso ?? undefined);
      })();
    };
    leer(false);
    const alCambiarHash = () => leer(true);
    window.addEventListener("hashchange", alCambiarHash);
    return () => {
      window.removeEventListener("hashchange", alCambiarHash);
      cancelar();
    };
  }, [activo, contactId, cancelar]);

  // Declarado después de la lectura: al montar, `pendiente` ya está puesto.
  useEffect(() => {
    if (!activo || pendiente.current) return;
    escribirUrlDeBandeja({ pedido: pedidoVisible({ panelAbierto, pestana, detalle }) });
  }, [activo, detalle, pestana, panelAbierto]);

  return { onDetalle: setDetalle, cancelar };
}
