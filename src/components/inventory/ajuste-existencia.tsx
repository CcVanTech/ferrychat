"use client";

import { useState } from "react";
import { ArrowDownUp } from "lucide-react";
import {
  MODOS_AJUSTE, MOTIVOS_AJUSTE, calcularAjuste, motivoParaEnviar, motivoPorDefecto,
  textoBoton, textoVistaPrevia, type ModoAjuste,
} from "@/lib/ajuste-inventario";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/**
 * Ajuste rápido de existencia (pestaña «Resumen» del cajón). Cada ajuste queda
 * en la trazabilidad con quién lo hizo, la hora y la existencia resultante. El
 * estado vive aquí: el cajón se vuelve a montar al cambiar de artículo.
 */
export function AjusteExistencia({
  item, cantidadRef, onAplicado,
}: {
  item: { id: string; stock: number; unit: string };
  cantidadRef: React.RefObject<HTMLInputElement | null>;
  /** Tras un ajuste aplicado: recarga el catálogo y la trazabilidad. */
  onAplicado: () => Promise<void> | void;
}) {
  const [modo, setModo] = useState<ModoAjuste>("agregar");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState(motivoPorDefecto("agregar"));
  const [nota, setNota] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [tocado, setTocado] = useState(false);
  const [guardando, setGuardando] = useState(false);

  function reiniciar(siguiente: ModoAjuste) {
    setModo(siguiente);
    setCantidad("");
    setMotivo(motivoPorDefecto(siguiente));
    setNota("");
    setTocado(false);
  }

  function elegirModo(siguiente: ModoAjuste) {
    setModo(siguiente);
    setMotivo(motivoPorDefecto(siguiente));
    setMensaje("");
  }

  async function aplicar() {
    setTocado(true);
    const calculo = calcularAjuste(modo, cantidad, item.stock);
    if (!calculo.ok) {
      cantidadRef.current?.focus();
      return;
    }
    setGuardando(true);
    setMensaje("Guardando ajuste…");
    const response = await fetch(`/api/inventory/${item.id}/adjust`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        delta: calculo.delta, reason: motivoParaEnviar(motivo, nota), idempotencyKey: crypto.randomUUID(),
      }),
    }).catch(() => null);
    setGuardando(false);
    if (!response?.ok) {
      setMensaje(response?.status === 409
        ? "El ajuste dejaría la existencia debajo de cero. Actualiza e intenta de nuevo."
        : "No se pudo aplicar el ajuste. Intenta de nuevo.");
      cantidadRef.current?.focus();
      return;
    }
    reiniciar(modo);
    setMensaje(`Ajuste registrado: existencia ${item.stock} → ${calculo.despues}.`);
    cantidadRef.current?.focus();
    await onAplicado();
  }

  const calculo = calcularAjuste(modo, cantidad, item.stock);
  const vista = textoVistaPrevia(modo, item.stock, calculo);
  const error = !calculo.ok && (tocado || cantidad.trim() !== "") ? calculo.motivo : null;
  const textoAccion = textoBoton(modo, calculo);

  return (
    <section id="ajustar-existencia" className="border-t pt-3">
      <h3 className="mb-2 kicker">Ajustar existencia</h3>
      <form className="space-y-2" noValidate onSubmit={(e) => { e.preventDefault(); void aplicar(); }}>
        <div role="radiogroup" aria-label="Tipo de ajuste" className="grid grid-cols-3 gap-1 rounded-full border bg-muted p-1">
          {MODOS_AJUSTE.map(({ valor, etiqueta }) => (
            <button key={valor} type="button" role="radio" aria-checked={modo === valor} disabled={guardando}
              onClick={() => elegirModo(valor)}
              className={cn(
                "inline-flex h-[30px] items-center justify-center rounded-full px-2 text-[12.5px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50",
                modo === valor ? "bg-card text-foreground shadow-sm" : "text-text-3 hover:text-foreground"
              )}>
              {etiqueta}
            </button>
          ))}
        </div>
        <div>
          <label htmlFor="ajuste-cantidad" className="text-xs text-text-2">
            {modo === "fijar" ? "Existencia contada" : "Cantidad"} ({item.unit})
          </label>
          <Input id="ajuste-cantidad" ref={cantidadRef} className="mt-1 h-8 text-[13px]" inputMode="numeric" autoComplete="off"
            placeholder={modo === "fijar" ? "Existencia real" : "Unidades"}
            value={cantidad} disabled={guardando}
            aria-invalid={error ? true : undefined} aria-describedby="ajuste-detalle"
            onChange={(e) => { setCantidad(e.target.value); setMensaje(""); }} />
          <div id="ajuste-detalle" className="mt-0.5 min-h-[18px] text-[11px]">
            {error ? <p className="text-destructive">{error}</p>
              : vista ? <p className="font-semibold tabular-nums text-foreground">{vista}</p>
              : <p className="text-text-3">Existencia actual: {item.stock} {item.unit}</p>}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-text-2">Motivo
            <Select value={motivo} disabled={guardando} onChange={(e) => setMotivo(e.target.value)}
              size="xs" className="mt-1">
              {MOTIVOS_AJUSTE[modo].map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </label>
          <label className="text-xs text-text-2">Nota (opcional)
            <Input className="mt-1 h-8 text-[13px]" maxLength={200} value={nota} disabled={guardando}
              onChange={(e) => setNota(e.target.value)} />
          </label>
        </div>
        <p className="text-[11px] text-text-3">
          Cada ajuste queda registrado en la trazabilidad con quién lo hizo, la hora y la existencia resultante.
        </p>
        <Button size="sm" type="submit" variant="secondary" disabled={guardando || !calculo.ok}
          title="Aplica el ajuste y lo registra con usuario, hora y existencia resultante">
          <ArrowDownUp className="mr-1.5 h-4 w-4" /> {guardando ? "Guardando…" : textoAccion}
        </Button>
        <p role="status" className="min-h-[18px] text-[11px] text-text-2">{mensaje}</p>
      </form>
    </section>
  );
}
