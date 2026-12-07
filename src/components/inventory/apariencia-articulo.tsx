"use client";

import { useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { GrupoOpciones } from "@/components/ui/grupo-opciones";
import { FotoArticulo } from "@/components/inventory/foto-articulo";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { ETIQUETAS_ICONO } from "@/lib/inventario-iconos";
import {
  AJUSTES_IMAGEN, ETIQUETAS_AJUSTE, ETIQUETAS_FONDO, FONDOS_ARTICULO, paletaDeFondo,
} from "@/lib/inventario-apariencia";
import type { AparienciaEdicion } from "@/lib/inventario-edicion";
import { CLASES_PALETA } from "@/lib/monograma";
import { cn } from "@/lib/utils";

/**
 * 081 (F3b) — Sección «Imagen» de la pestaña «Editar»: foto, ícono, ajuste y
 * fondo. Es CONTROLADA: el borrador vive en `EditarArticulo` y se guarda junto
 * con los datos (un solo PATCH). La foto es la excepción: se aplica al elegirla,
 * por su propia ruta, y por eso se rotula así.
 */

/** Muestra del fondo: el color del tema y, en «automático», un hueco punteado. */
const CLASE_MUESTRA_AUTO = "border-dashed border-border bg-background text-text-3";

export function ControlesImagen({
  item, valor, onCambio, deshabilitado, onFotoCambio,
}: {
  item: Articulo;
  valor: AparienciaEdicion;
  onCambio: (cambio: Partial<AparienciaEdicion>) => void;
  deshabilitado?: boolean;
  /** Tras elegir, cambiar o quitar la foto: recarga el catálogo. */
  onFotoCambio: () => void;
}) {
  const [verIconos, setVerIconos] = useState(false);
  const idIconos = useId();
  const alternarRef = useRef<HTMLButtonElement>(null);
  const tieneFoto = Boolean(item.imageUrl);
  const paletaIcono = valor.imageBg === "auto" ? undefined : paletaDeFondo(valor.imageBg, item.name);

  return (
    <div className="space-y-4">
      <div>
        <p className="kicker">Foto</p>
        <div className="mt-1">
          <FotoArticulo
            conVista={false}
            itemId={item.id}
            nombre={item.name}
            imagenUrl={item.imageUrl}
            icono={item.category?.icon}
            onCambio={onFotoCambio}
          />
        </div>
        <p className="mt-1 text-[11px] text-text-3">Se aplica al elegirla; no espera a «Guardar».</p>
      </div>

      <div>
        <p className="kicker">Ícono</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[13px] text-text-2">
            {valor.icon ? ETIQUETAS_ICONO[valor.icon] : "Usa el de la categoría"}
          </span>
          <button
            ref={alternarRef}
            type="button" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-9 shrink-0")}
            aria-expanded={verIconos} aria-controls={idIconos} disabled={deshabilitado}
            onClick={() => setVerIconos((v) => !v)}
          >
            {verIconos ? "Ocultar íconos" : "Elegir ícono"}
            <ChevronDown className={cn("h-4 w-4", verIconos && "rotate-180")} aria-hidden />
          </button>
        </div>
        <div id={idIconos} hidden={!verIconos} className="mt-3">
          {verIconos && (
            <SelectorIcono
              valor={valor.icon}
              onCambio={(icon) => onCambio({ icon })}
              // Al elegir con clic/Enter/Espacio se cierra y el foco vuelve al botón.
              onElegir={() => { setVerIconos(false); requestAnimationFrame(() => alternarRef.current?.focus()); }}
              nombre={item.name}
              deshabilitado={deshabilitado}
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
          valor={valor.imageFit}
          onCambio={(imageFit) => onCambio({ imageFit })}
          etiqueta="Ajuste de la imagen"
          deshabilitado={deshabilitado}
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
          valor={valor.imageBg}
          onCambio={(imageBg) => onCambio({ imageBg })}
          etiqueta="Fondo de la vista previa"
          deshabilitado={deshabilitado}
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
          {ETIQUETAS_FONDO[valor.imageBg]}
          {valor.imageBg === "auto" ? ": un color estable según el nombre del artículo." : "."}
        </p>
      </div>
    </div>
  );
}
