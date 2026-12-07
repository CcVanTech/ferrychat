"use client";

import { useEffect, useId, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GrupoOpciones } from "@/components/ui/grupo-opciones";
import { FotoArticulo } from "@/components/inventory/foto-articulo";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { ETIQUETAS_ICONO, esClaveIcono, type ClaveIcono } from "@/lib/inventario-iconos";
import {
  AJUSTES_IMAGEN, ETIQUETAS_AJUSTE, ETIQUETAS_FONDO, FONDOS_ARTICULO, ajusteSeguro, fondoSeguro, paletaDeFondo,
  type AjusteImagen, type FondoArticulo,
} from "@/lib/inventario-apariencia";
import { CLASES_PALETA } from "@/lib/monograma";
import { codigoDeError } from "@/lib/inventario-categorias-ui";
import { cn } from "@/lib/utils";

/**
 * 081 (F3b) — Foto y apariencia del artículo en la pestaña «Resumen» del cajón.
 * La vista previa es la miniatura real y se actualiza al instante con lo que se
 * elige; nada se guarda hasta pulsar «Guardar apariencia». Cualquier miembro
 * puede cambiar la apariencia (igual que la foto).
 */

type Borrador = { icon: ClaveIcono | null; imageFit: AjusteImagen; imageBg: FondoArticulo };

const deItem = (item: Articulo): Borrador => ({
  icon: esClaveIcono(item.icon) ? item.icon : null,
  imageFit: ajusteSeguro(item.imageFit),
  imageBg: fondoSeguro(item.imageBg),
});

const MENSAJES: Record<string, string> = {
  icono_invalido: "Ese ícono no está en la lista. Elige otro.",
  ajuste_invalido: "El ajuste de la imagen no es válido.",
  fondo_invalido: "Ese fondo no está en la lista.",
};

/** Muestra del fondo: el color del tema y, en «automático», un hueco punteado. */
const CLASE_MUESTRA_AUTO = "border-dashed border-border bg-background text-text-3";

export function AparienciaArticulo({
  item, onCambio, onMensaje,
}: {
  item: Articulo;
  /** Tras guardar o cambiar la foto: recarga el catálogo. */
  onCambio: () => void;
  onMensaje: (mensaje: string) => void;
}) {
  const inicial = deItem(item);
  const [borrador, setBorrador] = useState<Borrador>(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [verIconos, setVerIconos] = useState(false);
  const idIconos = useId();

  // Un valor guardado distinto (otra carga, otro artículo) vuelve a ser el punto de partida.
  useEffect(() => {
    setBorrador(deItem(item));
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.icon, item.imageFit, item.imageBg]);

  const cambiado = borrador.icon !== inicial.icon || borrador.imageFit !== inicial.imageFit || borrador.imageBg !== inicial.imageBg;
  const tieneFoto = Boolean(item.imageUrl);

  async function guardar() {
    setGuardando(true);
    setError("");
    const response = await fetch(`/api/inventory/${encodeURIComponent(item.id)}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...(borrador.icon !== inicial.icon ? { icon: borrador.icon } : {}),
        ...(borrador.imageFit !== inicial.imageFit ? { imageFit: borrador.imageFit } : {}),
        ...(borrador.imageBg !== inicial.imageBg ? { imageBg: borrador.imageBg } : {}),
      }),
    }).catch(() => null);
    setGuardando(false);
    if (!response?.ok) {
      const codigo = await codigoDeError(response);
      setError((codigo && MENSAJES[codigo]) ?? "No se pudo guardar la apariencia. Intenta de nuevo.");
      return;
    }
    onMensaje("Apariencia actualizada.");
    onCambio();
  }

  const paletaIcono = borrador.imageBg === "auto" ? undefined : paletaDeFondo(borrador.imageBg, item.name);

  return (
    <div className="space-y-4">
      <FotoArticulo
        itemId={item.id}
        nombre={item.name}
        imagenUrl={item.imageUrl}
        icono={item.category?.icon}
        apariencia={borrador}
        onCambio={onCambio}
      />

      <section aria-label="Apariencia" className="space-y-4 rounded-lg border bg-card p-3">
        <div>
          <p className="kicker">Ícono</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[13px] text-text-2">
              {borrador.icon ? ETIQUETAS_ICONO[borrador.icon] : "Usa el de la categoría"}
            </span>
            <Button
              size="sm" type="button" variant="outline" className="min-h-9 shrink-0"
              aria-expanded={verIconos} aria-controls={idIconos} disabled={guardando}
              onClick={() => setVerIconos((v) => !v)}
            >
              {verIconos ? "Ocultar íconos" : "Elegir ícono"}
              <ChevronDown className={cn("h-4 w-4", verIconos && "rotate-180")} aria-hidden />
            </Button>
          </div>
          <div id={idIconos} hidden={!verIconos} className="mt-3">
            {verIconos && (
              <SelectorIcono
                valor={borrador.icon}
                onCambio={(icon) => setBorrador((b) => ({ ...b, icon }))}
                nombre={item.name}
                deshabilitado={guardando}
                ariaLabel="Ícono del artículo"
                textoSin="Usar el de la categoría"
                descripcionSin="Se usa el ícono de su categoría o, sin él, las iniciales."
                paleta={paletaIcono}
              />
            )}
          </div>
          <p className="mt-1 text-[11px] text-text-3">Se ve cuando el artículo no tiene foto.</p>
        </div>

        <div>
          <p className="kicker">Ajuste de la imagen</p>
          <GrupoOpciones
            opciones={AJUSTES_IMAGEN}
            valor={borrador.imageFit}
            onCambio={(imageFit) => setBorrador((b) => ({ ...b, imageFit }))}
            etiqueta="Ajuste de la imagen"
            deshabilitado={guardando}
            className="mt-1 grid grid-cols-2 gap-1 rounded-full border bg-muted p-1"
            renderOpcion={(opcion, props, marcada) => (
              <button
                {...props}
                className={cn(
                  "inline-flex h-[30px] items-center justify-center rounded-full px-2 text-[12.5px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50",
                  marcada ? "bg-card text-foreground shadow-sm" : "text-text-3 hover:text-foreground"
                )}
              >
                {ETIQUETAS_AJUSTE[opcion]}
              </button>
            )}
          />
          <p className="mt-1 text-[11px] text-text-3">
            {tieneFoto ? "«Mostrar completa» deja ver toda la foto sobre el fondo elegido." : "Aplica cuando el artículo tiene foto."}
          </p>
        </div>

        <div>
          <p className="kicker">Fondo</p>
          <GrupoOpciones
            opciones={FONDOS_ARTICULO}
            valor={borrador.imageBg}
            onCambio={(imageBg) => setBorrador((b) => ({ ...b, imageBg }))}
            etiqueta="Fondo de la vista previa"
            deshabilitado={guardando}
            className="mt-1 flex flex-wrap gap-2"
            renderOpcion={(opcion, props, marcada) => (
              <button
                {...props}
                aria-label={ETIQUETAS_FONDO[opcion]}
                title={ETIQUETAS_FONDO[opcion]}
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50",
                  opcion === "auto" ? CLASE_MUESTRA_AUTO : CLASES_PALETA[opcion],
                  marcada && "ring-2 ring-primary ring-offset-2 ring-offset-background"
                )}
              >
                {marcada ? <Check className="h-4 w-4" aria-hidden /> : opcion === "auto" ? <span className="text-[11px] font-bold" aria-hidden>Aa</span> : null}
              </button>
            )}
          />
          <p className="mt-1 text-[11px] text-text-3" aria-live="polite">
            {ETIQUETAS_FONDO[borrador.imageBg]}
            {borrador.imageBg === "auto" ? ": un color estable según el nombre del artículo." : "."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" type="button" className="min-h-9" disabled={!cambiado || guardando} onClick={() => void guardar()}>
            {guardando ? "Guardando…" : "Guardar apariencia"}
          </Button>
          {cambiado && !guardando && (
            <Button size="sm" type="button" variant="ghost" className="min-h-9" onClick={() => { setBorrador(inicial); setError(""); }}>
              Descartar
            </Button>
          )}
        </div>
        <p role="status" className={cn("min-h-[16px] text-[11px]", error ? "text-danger-text" : "text-text-3")}>{error}</p>
      </section>
    </div>
  );
}
