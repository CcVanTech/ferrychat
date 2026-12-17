"use client";

import Link from "next/link";
import { useState } from "react";
import { enviar } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { estadoDeEnvio, ETIQUETA_ENVIO } from "@/lib/envios";
import type { Pedido } from "./pedidos";

/** Envío del pedido: fecha de salida, «En camino», chat y etiqueta. Va dentro de la pestaña Entrega. */
export function EnvioPedido({
  pedido, onCambio, onAviso, onEtiqueta,
}: { pedido: Pedido; onCambio: () => Promise<void>; onAviso: (t: string) => void; onEtiqueta: () => void }) {
  const [fecha, setFecha] = useState(pedido.shipDate ?? "");
  const [error, setError] = useState("");
  const abierto = ["borrador", "confirmado", "preparando"].includes(pedido.status);
  const puedeCamino = ["confirmado", "preparando"].includes(pedido.status) && pedido.deliveryType === "domicilio";
  const envio = estadoDeEnvio(pedido);

  async function guardar(cuerpo: { shipDate?: string | null; shipmentState?: "en_camino" | null }, texto: string) {
    setError("");
    const fallo = await enviar(`/api/orders/${encodeURIComponent(pedido.id)}/envio`, "PUT", cuerpo);
    if (fallo) { setError(fallo); return; }
    onAviso(texto);
    await onCambio();
  }

  return (
    <section aria-label="Envío" className="mb-3 space-y-2 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-bold">Envío</h4>
        {pedido.deliveryType === "domicilio" && (
          <span className="rounded-full border px-2.5 py-0.5 text-xs font-semibold">{ETIQUETA_ENVIO[envio]}</span>
        )}
      </div>
      <label className="block text-xs font-semibold text-text-2">Fecha de envío
        <div className="mt-1 flex gap-2">
          <Input type="date" value={fecha} disabled={!abierto} onChange={(e) => setFecha(e.target.value)} />
          <Button variant="outline" className="h-9" disabled={!abierto || fecha === (pedido.shipDate ?? "")} onClick={() => void guardar({ shipDate: fecha || null }, fecha ? "Fecha de envío guardada." : "Fecha de envío quitada.")}>Guardar</Button>
        </div>
      </label>
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {puedeCamino && (
          <Button variant="outline" className="h-9" onClick={() => void guardar({ shipmentState: envio === "en_camino" ? null : "en_camino" }, envio === "en_camino" ? "Ya no va en camino." : "Marcado en camino.")}>
            {envio === "en_camino" ? "Quitar «En camino»" : "Marcar en camino"}
          </Button>
        )}
        <Link href={pedido.conversationId ? `/inbox?conversation=${pedido.conversationId}` : `/inbox?contact=${pedido.contactId}`} className="inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-semibold hover:bg-accent">💬 Ver chat</Link>
        {pedido.deliveryType === "domicilio" && pedido.status !== "borrador" && pedido.status !== "cancelado" && (
          <Button variant="outline" className="h-9" onClick={onEtiqueta}>🏷 Imprimir etiqueta</Button>
        )}
      </div>
    </section>
  );
}
