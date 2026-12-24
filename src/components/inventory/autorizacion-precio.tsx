"use client";

import { useId, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Chip } from "@/components/ui/chip";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { AyudaCampo } from "@/components/inventory/ayuda-campo";
import { MENSAJE_MOTIVO_AUTORIZACION, motivoAutorizacionValido, normalizarMotivoAutorizacion } from "@/lib/motivo-autorizacion";
import { formatearFecha } from "@/lib/fechas";

/**
 * 117 — Autorización de precio normal bajo costo.
 * Solo aparece a quien tiene `pedidos.autorizar_bajo_costo`. Sin permiso de
 * costos la interfaz es neutra: no muestra importes, margen ni motivo ajeno,
 * y no revela el estado a quien no puede autorizar.
 */
export function AutorizacionPrecio({
  item,
  currency,
  puedeVerCostos,
  puedeEditarPrecio,
  onAutorizada,
  onCorregirPrecio,
}: {
  item: Articulo;
  currency: string;
  puedeVerCostos: boolean;
  puedeEditarPrecio: boolean;
  onAutorizada: () => Promise<void> | void;
  onCorregirPrecio: () => void;
}) {
  const estado = item.priceAuthorization;
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const id = useId();

  if (!estado || !estado.requerida) return null;

  async function autorizar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando || !estado) return;
    const limpio = normalizarMotivoAutorizacion(motivo);
    if (!motivoAutorizacionValido(limpio)) {
      setError(MENSAJE_MOTIVO_AUTORIZACION);
      return;
    }
    setEnviando(true);
    setError(null);
    setAviso(null);
    const response = await fetch(`/api/inventory/${item.id}/price-authorization`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ motivo: limpio, referencia: estado.referencia }),
    }).catch(() => null);
    setEnviando(false);
    if (!response?.ok) {
      if (response?.status === 409) {
        setError("El artículo cambió mientras revisabas. Vuelve a abrirlo para autorizar las condiciones nuevas.");
      } else if (response?.status === 403) {
        setError("No tienes permiso para autorizar este precio.");
      } else if (response?.status === 422) {
        setError("El artículo ya no necesita autorización o el motivo no es válido.");
      } else {
        setError("No se pudo guardar la autorización. Intenta de nuevo.");
      }
      return;
    }
    setMotivo("");
    setAviso("Autorización de precio guardada.");
    await onAutorizada();
  }

  const etiquetaAccion = puedeVerCostos ? "Autorizar precio a pérdida" : "Autorizar precio";
  const textoNeutro = puedeVerCostos
    ? "Este precio se encuentra por debajo del costo de adquisición. Para confirmarlo en pedidos necesita una autorización vigente para el precio y costo actuales."
    : "Este precio necesita una autorización vigente para confirmarse en pedidos.";
  const ayudaAutorizacion = puedeVerCostos
    ? `La autorización cubre únicamente el precio actual (${currency}) frente al costo vigente; no aprueba descuentos adicionales, que se autorizan aparte en el pedido. Se invalida si cambian el precio o el costo, y no revive al revertir el cambio.`
    : "La autorización cubre únicamente el precio actual; no aprueba descuentos adicionales, que se autorizan aparte en el pedido. Se invalida si cambian el precio o el costo, y no revive al revertir el cambio.";

  return (
    <section
      aria-labelledby={`${id}-titulo`}
      className={estado.vigente
        ? "space-y-2 rounded-lg border border-border bg-muted/40 p-3"
        : "space-y-3 rounded-lg border border-warning-soft bg-warning-tint p-3"}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5">
          <h3 id={`${id}-titulo`} className="text-sm font-semibold text-foreground">
            Autorización de precio
          </h3>
          <AyudaCampo texto={ayudaAutorizacion} etiqueta="Más información sobre la autorización de precio" />
        </div>
        {estado.vigente ? (
          <Chip tono="success" marca="icono" icono={CheckCircle2}>Vigente</Chip>
        ) : (
          <Chip tono="warning" marca="icono" icono={AlertTriangle}>Pendiente</Chip>
        )}
      </div>

      {estado.vigente ? (
        <div className="space-y-1 text-xs text-text-2">
          <p>
            {puedeVerCostos
              ? "Precio autorizado para el costo y precio vigentes."
              : "Autorización vigente para el precio actual."}
          </p>
          {puedeVerCostos && estado.motivo && (
            <p className="break-words">Motivo: <span className="text-foreground">{estado.motivo}</span></p>
          )}
          {puedeVerCostos && estado.autorizadaEn && (
            <p className="text-text-3">
              Registrada el {formatearFecha(estado.autorizadaEn)}
            </p>
          )}
        </div>
      ) : (
        <>
          <p className={puedeVerCostos ? "text-xs text-warning-text" : "text-xs text-text-2"}>
            {textoNeutro}
          </p>
          <form onSubmit={autorizar} className="space-y-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-motivo`} className="text-xs">Motivo</Label>
              <Input
                id={`${id}-motivo`}
                value={motivo}
                maxLength={200}
                disabled={enviando}
                placeholder={puedeVerCostos ? "Por qué se autoriza este precio" : "Motivo breve"}
                onChange={(e) => { setMotivo(e.target.value); setError(null); setAviso(null); }}
                className="h-10 text-[13px] md:h-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" className="min-h-10 sm:min-h-9" disabled={enviando}>
                {enviando ? "Guardando…" : etiquetaAccion}
              </Button>
              {puedeEditarPrecio && (
                <Button type="button" variant="outline" size="sm" className="min-h-10 sm:min-h-9" disabled={enviando}
                  onClick={onCorregirPrecio}>
                  Corregir precio
                </Button>
              )}
            </div>
          </form>
        </>
      )}
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      {aviso && <p role="status" className="text-xs text-success-text">{aviso}</p>}
    </section>
  );
}
