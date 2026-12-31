"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GrupoChipsFiltro } from "@/components/ui/chip-filtro";

/** Enlace de texto pequeño; en móvil el área de toque se amplía a 44 px. */
export const enlaceTexto =
  "relative rounded text-xs font-semibold text-brand-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:after:absolute max-sm:after:-inset-x-2 max-sm:after:-inset-y-3.5";

/** Botón de opciones de una gráfica; Esc o un clic fuera lo cierran. */
export function MenuGrafica({ grafica, children }: { grafica: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const etiqueta = `Opciones de ${grafica}`;
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    const fuera = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("keydown", tecla);
    document.addEventListener("pointerdown", fuera);
    return () => { document.removeEventListener("keydown", tecla); document.removeEventListener("pointerdown", fuera); };
  }, [abierto]);

  return <div ref={raiz} className="relative shrink-0">
    <Button ref={boton} variant="outline" size="icon" className="size-9 rounded-lg max-sm:size-11" aria-label={etiqueta}
      aria-haspopup="dialog" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)}>
      <SlidersHorizontal className="size-4" aria-hidden />
    </Button>
    <div id={id} hidden={!abierto} role="dialog" aria-label={etiqueta}
      className="absolute right-0 top-full z-30 mt-2 w-[284px] max-w-[calc(100vw-5rem)] space-y-3 rounded-xl border bg-popover p-3 shadow-pop">
      {children}
    </div>
  </div>;
}

export function OpcionGrafica<V extends string>({ titulo, valor, opciones, onCambio }: {
  titulo: string; valor: V; opciones: ReadonlyArray<{ valor: V; etiqueta: string }>; onCambio: (v: V) => void;
}) {
  return <div className="space-y-1.5">
    <p className="kicker">{titulo}</p>
    <GrupoChipsFiltro<V> etiqueta={titulo} chipClassName="min-h-11" valor={valor} opciones={opciones}
      onCambio={(v) => v && onCambio(v)} />
  </div>;
}
