"use client";

import { useState } from "react";
import { Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { formatMoneyCents } from "@/lib/money";
import { textoPorcentajeDeBps, type PromoPreviewDto, type PromoRedemptionDto } from "@/lib/promos";

type PromoDelPedidoDto = { preview: PromoPreviewDto | null; redemptions: PromoRedemptionDto[] };

function pesos(currency: string) {
  return (minor: number) => formatMoneyCents(minor, currency) ?? `${(minor / 100).toFixed(2)} ${currency}`;
}

export function ResumenImportes({
  currency, subtotalMinor, discountMinor, taxMinor, totalMinor,
}: {
  currency: string;
  subtotalMinor: number; discountMinor: number; taxMinor: number; totalMinor: number;
}) {
  const dinero = pesos(currency);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
      <div><dt className="text-xs text-text-3">Subtotal</dt><dd className="font-semibold tabular-nums text-foreground">{dinero(subtotalMinor)}</dd></div>
      <div><dt className="text-xs text-text-3">Descuento</dt><dd className="font-semibold tabular-nums text-success-text">−{dinero(discountMinor)}</dd></div>
      <div><dt className="text-xs text-text-3">IVA</dt><dd className="font-semibold tabular-nums text-foreground">{dinero(taxMinor)}</dd></div>
      <div><dt className="text-xs text-text-3">Total</dt><dd className="font-bold tabular-nums text-foreground">{dinero(totalMinor)}</dd></div>
    </dl>
  );
}

function etiquetaValor(
  kind: "percent" | "fixed", percentBps: number | null, fixedValueMinor: number | null,
  currency: string | null, dinero: (minor: number, currency: string | null) => string,
): string {
  if (kind === "percent") return textoPorcentajeDeBps(percentBps);
  return dinero(fixedValueMinor ?? 0, currency);
}

/**
 * 094 — Código de descuento del pedido.
 *
 * En borrador se aplica, se quita y se ve la vista previa (subtotal previo al
 * IVA, descuento, IVA y total) sin consumir cupo; con cambios locales sin
 * guardar se pide guardar para recalcular. En estados posteriores se muestra
 * el snapshot histórico del canje (aunque la promoción cambie o se libere).
 */
/** 117 — Ganadores por línea, motivo de descartes y aviso de autorización (sin costos). */
export function DetallePromocionesPreview({
  preview, nombres, currency, puedeAutorizarCosto, puedeVerCosto, ocultarAviso = false,
}: {
  preview: PromoPreviewDto;
  nombres?: ReadonlyMap<string, string>;
  currency: string;
  puedeAutorizarCosto?: boolean;
  puedeVerCosto?: boolean;
  /** En diálogos de confirmación el aviso de autorización se muestra una sola vez. */
  ocultarAviso?: boolean;
}) {
  if (preview.status !== "valida") return null;
  const dinero = (minor: number) => formatMoneyCents(minor, preview.currency || currency) ?? "";
  const ganadores = preview.ganadoresPorLinea ?? [];
  const descartes = preview.descartes ?? [];
  const nombreLinea = (lineId: string) => nombres?.get(lineId) ?? `Línea ${lineId.slice(-4)}`;
  const nombreGanador = (g: { origin: string; code: string; nombre?: string | null }) => {
    if (g.origin !== "automatica") return `Código ${g.code}`;
    const nombre = g.nombre?.trim();
    if (nombre) return nombre;
    return g.code && !g.code.startsWith("AUT-") ? g.code : "Promoción automática";
  };
  const revelaCausa = Boolean(puedeAutorizarCosto && puedeVerCosto);
  return (
    <div className="space-y-2 text-[13px]">
      {ganadores.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-text-2">Qué promoción ganó en cada línea</p>
          <ul className="mt-1 divide-y divide-border/60 rounded-lg border">
            {ganadores.map((g) => (
              <li key={`${g.lineId}-${g.promoId}`} className="flex flex-wrap items-baseline justify-between gap-x-2 px-2.5 py-1.5">
                <span className="min-w-0 break-words text-foreground">{nombreLinea(g.lineId)}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-text-2">
                  <Chip tono={g.origin === "automatica" ? "info" : "neutral"}>
                    {nombreGanador(g)}
                  </Chip>
                  <span className="font-semibold tabular-nums text-success-text">−{dinero(g.discountMinor)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {descartes.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-text-2">Por qué no se aplicó el código</p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-text-2">
            {descartes.map((d) => (
              <li key={`${d.promoId}-${d.motivo}`}>
                {d.origin === "codigo" && d.code
                  ? <span className="font-mono">{d.code}</span>
                  : (d.nombre?.trim() || "Promoción automática")}: {d.mensaje}
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview.requiereAutorizacion && !ocultarAviso && (
        <div role="note" className="rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-[13px] text-warning-text">
          <p className="font-semibold">
            {revelaCausa
              ? "Con este descuento, algún artículo se vende por debajo de su costo."
              : "Este pedido necesita que el propietario o un administrador lo confirme. Queda guardado en borrador."}
          </p>
          <p className="mt-0.5 text-xs">
            {puedeAutorizarCosto
              ? (revelaCausa
                ? "Escribe el motivo para autorizarlo."
                : "Escribe el motivo para autorizarlo; queda registrado con tu nombre, la fecha y el motivo.")
              : "Pide a un propietario o administrador que lo confirme."}
          </p>
        </div>
      )}
      <p className="text-[13px] font-semibold tabular-nums text-success-text">
        Ahorro total: −{dinero(preview.discountMinor)}
      </p>
    </div>
  );
}

export function PromoDelPedido({
  orderId,
  estado,
  editable,
  hayCambios,
  ocupado,
  currency,
  promoCode,
  promo,
  nombres,
  puedeAutorizarCosto,
  puedeVerCosto,
  onRespuesta,
  onAviso,
}: {
  orderId: string;
  estado: string;
  editable: boolean;
  hayCambios: boolean;
  ocupado: boolean;
  currency: string;
  promoCode: string | null;
  promo: PromoDelPedidoDto | null | undefined;
  nombres?: ReadonlyMap<string, string>;
  puedeAutorizarCosto?: boolean;
  puedeVerCosto?: boolean;
  onRespuesta: (r: Response) => Promise<void>;
  onAviso: (texto: string) => void;
}) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const preview = promo?.preview ?? null;
  const redemptions = promo?.redemptions ?? [];
  const ultimo = redemptions[0] ?? null;

  async function enviar(code: string | null) {
    if (enviando || ocupado) return;
    setEnviando(true);
    setError("");
    const r = await fetch(`/api/orders/${encodeURIComponent(orderId)}/promo`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }),
    }).catch(() => null);
    setEnviando(false);
    if (!r) { setError("No se pudo guardar el código. Revisa tu conexión y vuelve a intentar."); return; }
    if (!r.ok) {
      const data = await r.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
      if (r.status === 404) setError("El pedido ya no existe.");
      else if (r.status === 409 && data?.error?.code === "pedido_no_borrador") setError("Solo un borrador admite aplicar o quitar un código.");
      else setError(data?.error?.message ?? "No se pudo aplicar el código.");
      return;
    }
    setTexto("");
    await onRespuesta(r);
    onAviso(code === null ? "Código quitado del pedido." : "Código aplicado al borrador. Revisa el descuento antes de confirmar.");
  }

  if (!editable) {
    if (!ultimo && !(promoCode && estado !== "borrador")) return null;
    if (!ultimo) {
      return (
        <section aria-label="Código de descuento" className="rounded-xl border bg-card px-3 py-2.5">
          <p className="flex items-center gap-2 text-[13px] text-text-2">
            <Tag className="h-4 w-4 shrink-0 text-text-3" aria-hidden />
            Código propuesto: <strong className="font-mono">{promoCode}</strong>{" "}
            <Chip tono="neutral">Sin canje</Chip>
          </p>
        </section>
      );
    }
    const estadoCanje = ultimo.status === "activo" ? "Canje activo" : ultimo.releaseReason === "cancelado" ? "Liberado al cancelar" : "Liberado al volver a borrador";
    return (
      <section aria-label="Código de descuento" className="space-y-2 rounded-xl border bg-card px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Tag className="h-4 w-4 shrink-0 text-text-3" aria-hidden />
          <span className="text-[13px] font-semibold text-foreground">Código <span className="font-mono">{ultimo.code}</span></span>
          <Chip tono={ultimo.status === "activo" ? "success" : "neutral"}>{estadoCanje}</Chip>
          <span className="text-xs text-text-2">
            {etiquetaValor(ultimo.kind, ultimo.percentBps, ultimo.fixedValueMinor, ultimo.currency, (m, c) => formatMoneyCents(m, c ?? currency) ?? "")}
          </span>
        </div>
        <ResumenImportes currency={ultimo.currency}
          subtotalMinor={ultimo.subtotalMinor} discountMinor={ultimo.discountMinor}
          taxMinor={ultimo.taxMinor} totalMinor={ultimo.totalMinor} />
        <p className="text-xs text-text-3">
          Importes congelados al confirmar; editar la promoción o el catálogo no los cambia.
          {redemptions.length > 1 && ` Hay ${redemptions.length} canjes históricos; se muestra el último.`}
        </p>
      </section>
    );
  }

  const previewValida = preview?.status === "valida";
  const ganadores = previewValida ? (preview.ganadoresPorLinea ?? []) : [];
  const codigoAplicadoEnPreview = previewValida && Boolean(promoCode)
    && ganadores.some((g) => g.origin === "codigo" && g.code === promoCode);
  const codigoAplicado = promoCode ?? (previewValida ? preview.code : null);
  const esAutomatica = !promoCode && previewValida;
  const bloqueado = ocupado || enviando;

  if (!codigoAplicado && !esAutomatica) {
    return (
      <section aria-label="Código de descuento" className="space-y-1.5 rounded-xl border bg-card px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Tag className="h-4 w-4 shrink-0 text-text-3" aria-hidden />
          <label htmlFor={`ped-promo-${orderId}`} className="text-[13px] font-semibold text-text-2">Código de descuento</label>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
            <Input id={`ped-promo-${orderId}`} aria-label="Código de descuento" placeholder="Código"
              maxLength={60} value={texto} disabled={bloqueado || hayCambios}
              onChange={(e) => setTexto(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter" && texto.trim() && !hayCambios) { e.preventDefault(); void enviar(texto); } }}
              className="h-9 w-full min-w-[9rem] max-w-[15rem] font-mono uppercase" />
            <Button variant="outline" className="h-9" disabled={bloqueado || hayCambios || !texto.trim()}
              onClick={() => void enviar(texto)}>Aplicar</Button>
          </div>
        </div>
        {hayCambios && <p className="text-xs text-warning-text">Guarda los cambios del borrador para aplicar un código.</p>}
        {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      </section>
    );
  }

  return (
    <section aria-label="Código de descuento" className="space-y-2 rounded-xl border bg-card px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Tag className="h-4 w-4 shrink-0 text-text-3" aria-hidden />
        <span className="text-[13px] font-semibold text-foreground">
          {esAutomatica ? "Promoción automática" : <>Código <span className="font-mono">{codigoAplicado}</span></>}
        </span>
        {previewValida && (esAutomatica || codigoAplicadoEnPreview ? (
          <Chip tono="success">
            {etiquetaValor(preview.kind, preview.percentBps, preview.fixedValueMinor, preview.currency, (m, c) => formatMoneyCents(m, c ?? currency) ?? "")}
          </Chip>
        ) : !esAutomatica ? (
          <Chip tono="warning">No aplicado</Chip>
        ) : null)}
        {!esAutomatica && (
          <Button variant="ghost" className="ml-auto min-h-11 sm:min-h-0 sm:h-9" disabled={bloqueado || hayCambios}
            onClick={() => void enviar(null)}>Quitar</Button>
        )}
      </div>
      {preview?.status === "valida" ? (
        <>
          <ResumenImportes currency={preview.currency}
            subtotalMinor={preview.subtotalMinor} discountMinor={preview.discountMinor}
            taxMinor={preview.taxMinor} totalMinor={preview.totalMinor} />
          <DetallePromocionesPreview preview={preview} nombres={nombres} currency={currency}
            puedeAutorizarCosto={puedeAutorizarCosto} puedeVerCosto={puedeVerCosto} />
          <p className="text-xs text-text-3">
            Descuento antes del IVA por línea; la vista previa no consume cupo. Al confirmar se revalida el cupo, la vigencia y este cálculo.
          </p>
        </>
      ) : preview?.status === "invalida" ? (
        <p role="alert" className="text-[13px] text-danger-text">{preview.mensaje}</p>
      ) : null}
      {hayCambios && <p className="text-xs text-warning-text">Guarda los cambios del borrador para recalcular la vista previa del código; no se confirmará con un cálculo viejo.</p>}
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
    </section>
  );
}
