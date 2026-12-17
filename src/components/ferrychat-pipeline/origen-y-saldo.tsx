"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { chip, enviar } from "@/components/ferrychat-inventario/comunes";
import { useSaldos } from "@/components/use-saldos";
import { ETIQUETA_ORIGEN, ORIGENES } from "@/lib/direccion";
import { formatTotales } from "@/lib/money";
import { saldoDeContacto } from "@/lib/saldos";

/** En el trato: lo que debe el cliente y de qué red social llegó. */
export function OrigenYSaldo({ contactId }: { contactId: string }) {
  const [origen, setOrigen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const debe = saldoDeContacto(useSaldos(), contactId);
  useEffect(() => {
    void fetch(`/api/contacts/${contactId}/extra`).then((r) => (r.ok ? r.json() : null)).then((d: { origin: string | null } | null) => d && setOrigen(d.origin)).catch(() => {});
  }, [contactId]);

  async function elegir(o: string) {
    const siguiente = origen === o ? null : o;
    setError("");
    const fallo = await enviar(`/api/contacts/${contactId}/extra`, "PATCH", { origin: siguiente });
    if (fallo) setError(fallo); else setOrigen(siguiente);
  }

  return (
    <section aria-label="Origen y saldo" className="space-y-3 border-b p-4">
      {debe && (
        <p className="flex items-center justify-between gap-2 rounded-md border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] font-semibold text-danger-text">
          <span className="flex items-center gap-2"><TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />Falta cobrar {formatTotales(debe.totales)}</span>
          <Link href={`/orders#pedido=${debe.pedidos[0]!.orderId}`} className="shrink-0 rounded-md border border-danger-soft bg-background px-2 py-1 text-xs">Registrar abono</Link>
        </p>
      )}
      <div>
        <h4 className="kicker mb-1.5 text-text-2">Origen del cliente</h4>
        <div role="group" aria-label="Origen del cliente" className="flex flex-wrap gap-1.5">
          {ORIGENES.map((o) => <button key={o} type="button" aria-pressed={origen === o} className={chip(origen === o)} onClick={() => void elegir(o)}>{ETIQUETA_ORIGEN[o]}</button>)}
        </div>
        {error && <p role="alert" className="mt-1 text-xs text-danger-text">{error}</p>}
      </div>
    </section>
  );
}
