"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ETIQUETA_ORIGEN, ORIGENES, type Origen } from "@/lib/direccion";
import { formatMoneyCents } from "@/lib/money";
import { saldoDeContacto } from "@/lib/saldos";
import { useSaldos } from "@/components/use-saldos";
import { cn } from "@/lib/utils";
import { DireccionesCliente, leerExtra, type ExtraContacto } from "./direcciones-cliente";

/** Datos del cliente en «Detalles»: origen, direcciones, historial y atajos. */
export function FichaCliente({
  contactId, pedidos,
}: {
  contactId: string;
  /** Pedidos del cliente; `null` con el módulo apagado. */
  pedidos: ReadonlyArray<{ status: string }> | null;
}) {
  const [extra, setExtra] = useState<ExtraContacto | null>(null);
  const [error, setError] = useState("");
  const saldo = saldoDeContacto(useSaldos(pedidos !== null), contactId);
  useEffect(() => { void leerExtra(contactId).then(setExtra); }, [contactId]);

  async function elegir(o: Origen) {
    const origin = extra?.origin === o ? null : o;
    setError("");
    const r = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/extra`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ origin }),
    }).catch(() => null);
    if (!r?.ok) { setError("No se pudo guardar el origen."); return; }
    setExtra((await r.json()) as ExtraContacto);
  }

  if (!extra) return null;
  const vigentes = pedidos?.filter((p) => p.status !== "cancelado").length ?? 0;
  const enlace = "rounded-md border px-3 py-1.5 text-[13px] font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <section aria-label="Datos del cliente" className="space-y-3 border-b px-4 py-3">
      <div>
        <h4 className="kicker text-text-2">Origen del cliente</h4>
        <div role="group" aria-label="Origen del cliente" className="mt-2 flex flex-wrap gap-1.5">
          {ORIGENES.map((o) => (
            <button
              key={o} type="button" aria-pressed={extra.origin === o} onClick={() => void elegir(o)}
              className={cn(
                "h-8 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                extra.origin === o ? "border-brand bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent"
              )}
            >
              {ETIQUETA_ORIGEN[o]}
            </button>
          ))}
        </div>
        {error && <p role="alert" className="mt-1 text-xs text-danger-text">{error}</p>}
      </div>
      <div>
        <h4 className="kicker mb-2 text-text-2">Direcciones guardadas</h4>
        <DireccionesCliente contactId={contactId} direcciones={extra.addresses} onGuardada={setExtra} />
      </div>
      <dl className="space-y-1 text-[13px]">
        <div className="flex justify-between gap-2"><dt className="text-text-2">Cliente desde</dt>
          <dd>{new Date(extra.createdAt).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "")}</dd></div>
        {pedidos && <div className="flex justify-between gap-2"><dt className="text-text-2">Pedidos</dt><dd className="font-semibold">{vigentes}</dd></div>}
        {saldo && <div className="flex justify-between gap-2"><dt className="text-text-2">Saldo pendiente</dt>
          <dd className="font-bold tabular-nums text-danger-text">{formatMoneyCents(saldo.saldoMinor, saldo.currency)}</dd></div>}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link href="/pipeline" className={enlace}>Ir a Pipeline</Link>
        {pedidos && <Link href="/orders" className={enlace}>Ir a Pedidos</Link>}
      </div>
    </section>
  );
}
