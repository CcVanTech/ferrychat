"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Maximize2, Minimize2, Palette } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { GrupoOpciones } from "@/components/ui/grupo-opciones";
import { FotoArticulo, type FaseFoto } from "@/components/inventory/foto-articulo";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { ETIQUETAS_ICONO } from "@/lib/inventario-iconos";
import {
  AJUSTES_IMAGEN, ETIQUETAS_AJUSTE, ETIQUETAS_FONDO, FONDOS_ARTICULO, etiquetaDeFondo, fondoLibre, paletaDeFondo,
  type AjusteImagen, type FondoPreset,
} from "@/lib/inventario-apariencia";
import { COLOR_LIBRE_SUGERIDO, estiloDeFondoLibre, normalizarHex } from "@/lib/color-fondo";
import type { AparienciaEdicion } from "@/lib/inventario-edicion";
import { CLASES_PALETA } from "@/lib/monograma";
import { cn } from "@/lib/utils";
import { AyudaCampo } from "@/components/inventory/ayuda-campo";

/**
 * 081 (F3b/F3c) — Sección «Imagen» de la pestaña «Editar». Es CONTROLADA: el
 * borrador vive en `EditarArticulo` y se guarda junto con los datos (un solo
 * PATCH). Orden: ÍCONO (independiente de la foto, se ve cuando no hay foto) y
 * después FOTO con sus ajustes (ajuste y fondo). La foto es la excepción: se
 * aplica al elegirla, por su propia ruta, y por eso se rotula así.
 */

/** Muestra del fondo «automático»: un hueco punteado. */
const CLASE_MUESTRA_AUTO = "border-dashed border-border bg-background text-text-3";
const MUESTRA = "grid h-8 w-8 place-items-center rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50";
const MARCADA = "ring-2 ring-primary ring-offset-2 ring-offset-background";

type OpcionFondo = FondoPreset | "libre";
const OPCIONES_FONDO: readonly OpcionFondo[] = [...FONDOS_ARTICULO, "libre"];

const ICONO_AJUSTE: Record<AjusteImagen, typeof Maximize2> = { cover: Maximize2, contain: Minimize2 };

export function ControlesImagen({
  item, valor, onCambio, deshabilitado, subiendo, onFotoCambio, onFase,
}: {
  item: Articulo;
  valor: AparienciaEdicion;
  onCambio: (cambio: Partial<AparienciaEdicion>) => void;
  deshabilitado?: boolean;
  /** Hay una foto subiéndose (o quitándose): el ícono no se ofrece mientras tanto. */
  subiendo?: boolean;
  /** Tras elegir, cambiar o quitar la foto: recarga el catálogo. */
  onFotoCambio: () => void;
  /** Etapa de la carga de la foto (la vista previa en vivo muestra el progreso). */
  onFase: (fase: FaseFoto | null) => void;
}) {
  const [verIconos, setVerIconos] = useState(false);
  const idIconos = useId();
  const alternarRef = useRef<HTMLButtonElement>(null);
  const tieneFoto = Boolean(item.imageUrl);
  const libre = fondoLibre(valor.imageBg);
  const paletaIcono = valor.imageBg === "auto" || libre ? undefined : paletaDeFondo(valor.imageBg, item.name);

  // Código hexadecimal escrito a mano: solo se aplica cuando es válido.
  const [texto, setTexto] = useState(libre ?? "");
  useEffect(() => {
    if (libre && normalizarHex(texto) !== libre) setTexto(libre);
    // Solo cuando cambia el color aplicado (p. ej. desde el selector nativo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libre]);
  const hexInvalido = texto.trim() !== "" && normalizarHex(texto) === null;

  function elegirFondo(opcion: OpcionFondo) {
    if (opcion === "libre") {
      if (!libre) onCambio({ imageBg: COLOR_LIBRE_SUGERIDO });
      return;
    }
    onCambio({ imageBg: opcion });
  }

  // El ícono solo aplica sin foto: con foto (o una subiéndose) la opción no se ofrece.
  const mostrarIcono = !tieneFoto && !subiendo;

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center gap-0.5">
          <p className="kicker">Foto</p>
          <AyudaCampo texto="La foto se aplica al elegirla; no espera a «Guardar». El ícono se ve cuando el artículo no tiene foto." etiqueta="Más información sobre la foto y el ícono" />
        </div>
        <div className="mt-2">
          <FotoArticulo
            conVista={false}
            itemId={item.id}
            nombre={item.name}
            imagenUrl={item.imageUrl}
            icono={item.category?.icon}
            deshabilitado={deshabilitado}
            onFase={onFase}
            onCambio={onFotoCambio}
            extra={mostrarIcono ? (
              <button
                ref={alternarRef}
                type="button"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-9 min-w-0 max-w-full")}
                aria-expanded={verIconos} aria-controls={idIconos} disabled={deshabilitado}
                onClick={() => setVerIconos((v) => !v)}
              >
                <span className="truncate">Ícono: {valor.icon ? ETIQUETAS_ICONO[valor.icon] : "el de la categoría"}</span>
                <ChevronDown className={cn("h-4 w-4 shrink-0", verIconos && "rotate-180")} aria-hidden />
              </button>
            ) : undefined}
          />
        </div>
        {mostrarIcono && (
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
        )}
      </div>

        {/* Ajuste y fondo de la foto, en una sola fila compacta (se parte en dos líneas si no cabe). */}
        <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
          <div>
            <div className="flex items-center gap-0.5">
              <p className="kicker">Ajuste</p>
              <AyudaCampo
                texto={tieneFoto
                  ? "«Mostrar completa» deja ver toda la foto; el fondo se ve en las franjas y en las partes transparentes."
                  : "El ajuste aplica cuando el artículo tiene foto."}
                etiqueta="Más información sobre el ajuste de la imagen"
              />
            </div>
            <GrupoOpciones
              opciones={AJUSTES_IMAGEN}
              valor={valor.imageFit}
              onCambio={(imageFit) => onCambio({ imageFit })}
              etiqueta="Ajuste de la imagen"
              deshabilitado={deshabilitado}
              className="mt-1 flex gap-1 rounded-full border bg-muted p-1"
              renderOpcion={(opcion, props, marcada) => {
                const Icono = ICONO_AJUSTE[opcion];
                return (
                  <button
                    {...props}
                    aria-label={ETIQUETAS_AJUSTE[opcion]}
                    title={ETIQUETAS_AJUSTE[opcion]}
                    className={cn(
                      "grid h-9 w-9 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50",
                      marcada ? "bg-card text-foreground shadow-sm" : "text-text-3 hover:text-foreground"
                    )}
                  >
                    <Icono className="h-4 w-4" aria-hidden />
                  </button>
                );
              }}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-0.5">
              <p className="kicker">Fondo</p>
              <AyudaCampo
                texto={`El fondo también colorea el ícono y las iniciales. «Automático» usa un color estable según el nombre del artículo.${tieneFoto ? " Se ve en las franjas y en las partes transparentes." : ""}`}
                etiqueta="Más información sobre el fondo"
              />
            </div>
            <GrupoOpciones
              opciones={OPCIONES_FONDO}
              valor={libre ? "libre" : (valor.imageBg as FondoPreset)}
              onCambio={elegirFondo}
              etiqueta="Fondo de la vista previa"
              deshabilitado={deshabilitado}
              className="mt-1 flex flex-wrap gap-1.5"
              renderOpcion={(opcion, props, marcada) => {
                const etiqueta = opcion === "libre" ? (libre ? etiquetaDeFondo(libre) : "Color libre") : ETIQUETAS_FONDO[opcion];
                const estilo = opcion === "libre" && libre ? estiloDeFondoLibre(libre) : undefined;
                return (
                  <button
                    {...props}
                    aria-label={etiqueta}
                    title={etiqueta}
                    style={estilo}
                    className={cn(
                      MUESTRA,
                      opcion === "libre" ? (libre ? "border-border" : CLASE_MUESTRA_AUTO)
                        : opcion === "auto" ? CLASE_MUESTRA_AUTO : CLASES_PALETA[opcion],
                      marcada && MARCADA
                    )}
                  >
                    {marcada ? <Check className="h-4 w-4" aria-hidden />
                      : opcion === "auto" ? <span className="text-[11px] font-bold" aria-hidden>Aa</span>
                      : opcion === "libre" ? <Palette className="h-4 w-4" aria-hidden />
                      : null}
                  </button>
                );
              }}
            />
            <p className="mt-1 text-[11px] text-text-3" aria-live="polite">
              {etiquetaDeFondo(valor.imageBg)}
            </p>
          </div>
        </div>

        {libre && (
          <div className="flex flex-wrap items-start gap-3 rounded-lg border bg-card p-3">
            <div className="space-y-1">
              <label htmlFor={`${idIconos}-color`} className="text-xs text-text-2">Color</label>
              <input
                id={`${idIconos}-color`} type="color" value={libre} disabled={deshabilitado}
                aria-label="Elegir el color del fondo"
                onChange={(e) => { const n = normalizarHex(e.target.value); if (n) onCambio({ imageBg: n }); }}
                className="block h-9 w-14 cursor-pointer rounded-md border bg-background p-0.5 disabled:opacity-50"
              />
            </div>
            <div className="min-w-[8rem] flex-1 space-y-1">
              <div className="flex items-center gap-0.5">
                <label htmlFor={`${idIconos}-hex`} className="text-xs text-text-2">Código (#rrggbb)</label>
                <AyudaCampo
                  texto="El texto y el ícono sobre este color se ajustan solos para leerse. Usa el formato #rrggbb; mientras no sea válido se conserva el último color."
                  etiqueta="Más información sobre el código de color"
                />
              </div>
              <input
                id={`${idIconos}-hex`} type="text" inputMode="text" autoComplete="off" spellCheck={false} maxLength={7}
                value={texto} disabled={deshabilitado}
                aria-invalid={hexInvalido || undefined} aria-describedby={hexInvalido ? `${idIconos}-hex-ayuda` : undefined}
                onChange={(e) => {
                  setTexto(e.target.value);
                  const n = normalizarHex(e.target.value);
                  if (n) onCambio({ imageBg: n });
                }}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50 md:h-8"
              />
              {hexInvalido && (
                <p id={`${idIconos}-hex-ayuda`} className="text-[11px] text-danger-text">
                  Usa el formato #rrggbb (por ejemplo #1a2b3c). Mientras no sea válido se conserva el último color.
                </p>
              )}
            </div>
          </div>
        )}

    </div>
  );
}
