"use client";

import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { GrupoOpciones } from "@/components/ui/grupo-opciones";
import { IconoFamilia } from "@/components/inventory/icono-familia";
import { SelectorIcono } from "@/components/inventory/selector-icono";
import { EMOJI_CATEGORIES, EMOJIS, filterEmojis, type EmojiCategory } from "@/lib/emojis";
import { esClaveIcono } from "@/lib/inventario-iconos";
import { esEmojiFamilia } from "@/lib/familias-icono";
import { cn } from "@/lib/utils";

/**
 * 096 — Selector de ícono de una familia: lista cerrada reutilizando el
 * selector de Categorías, emoji local con búsqueda y categorías (las mismas
 * piezas y catálogo que el selector de emojis), o «Sin ícono». Nada de subir
 * archivos ni escribir URLs/HTML: el valor es siempre una clave, un emoji del
 * catálogo o `null`.
 */

type ModoIconoFamilia = "lista" | "emoji" | "ninguno";
const MODOS: readonly ModoIconoFamilia[] = ["lista", "emoji", "ninguno"];
const ETIQUETA_MODO: Record<ModoIconoFamilia, string> = {
  lista: "Ícono de lista", emoji: "Emoji", ninguno: "Sin ícono",
};

function modoDe(valor: string | null): ModoIconoFamilia {
  if (esClaveIcono(valor)) return "lista";
  if (esEmojiFamilia(valor)) return "emoji";
  return "ninguno";
}

type CategoriaEmoji = EmojiCategory | "all";
const CATEGORIAS_EMOJI: ReadonlyArray<{ id: CategoriaEmoji; etiqueta: string; icono: string }> = [
  { id: "all", etiqueta: "Todos", icono: "🔎" },
  ...EMOJI_CATEGORIES.map((c) => ({ id: c.id as CategoriaEmoji, etiqueta: c.label, icono: c.icon })),
];

function VistaPreviaIcono({ valor }: { valor: string | null }) {
  const tipo = esEmojiFamilia(valor) ? "emoji" : null;
  const etiqueta = tipo === "emoji" ? EMOJIS.find((e) => e.value === valor)?.label : null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="grid h-12 w-12 place-items-center rounded-md border bg-background">
        <IconoFamilia icono={valor} tamano="h-6 w-6" className="text-[24px]" />
      </span>
      <span className="min-w-0 flex-1 text-xs text-text-3" aria-live="polite">
        {tipo === "emoji"
          ? (etiqueta ? `Emoji elegido: ${etiqueta}.` : "Emoji elegido.")
          : "Sin ícono: el árbol mostrará una carpeta neutra y el nombre seguirá igual."}
      </span>
    </div>
  );
}

/** Buscador y cuadrícula de emojis del catálogo local, con la selección única accesible. */
function SelectorEmojiFamilia({
  valor, onCambio, etiqueta, deshabilitado,
}: {
  valor: string | null;
  onCambio: (emoji: string) => void;
  etiqueta: string;
  deshabilitado?: boolean;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState<CategoriaEmoji>("all");
  const idBusqueda = useId();
  const resultados = useMemo(
    () => filterEmojis(busqueda, categoria === "all" ? "all" : categoria),
    [busqueda, categoria],
  );
  const buscando = busqueda.trim().length > 0;
  const etiquetas = useMemo(() => new Map(resultados.map((e) => [e.value, e.label])), [resultados]);
  const opciones = useMemo(() => resultados.map((e) => e.value), [resultados]);
  const etiquetaCategoria = categoria === "all"
    ? "Todos"
    : CATEGORIAS_EMOJI.find((c) => c.id === categoria)?.etiqueta ?? "Todos";

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-text-3" strokeWidth={1.7} />
        <input
          id={idBusqueda} type="search" aria-label="Buscar emojis" placeholder="Buscar emoji…"
          value={busqueda}
          onChange={(e) => { setBusqueda(e.target.value); setCategoria("all"); }}
          className="h-9 w-full rounded-md border border-border-strong bg-subtle py-2 pl-8 pr-2 text-sm text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-text-3 focus:border-brand focus:ring-[3px] focus:ring-brand-soft"
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        />
      </div>
      <div role="group" aria-label="Categorías de emojis" className="flex gap-0.5 overflow-x-auto border-b pb-2">
        {CATEGORIAS_EMOJI.map((item) => (
          <button
            key={item.id} type="button" aria-label={item.etiqueta} title={item.etiqueta}
            aria-pressed={!buscando && categoria === item.id}
            onClick={() => { setCategoria(item.id); setBusqueda(""); }}
            className={cn(
              "grid h-9 w-9 shrink-0 place-items-center rounded-md text-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
              !buscando && categoria === item.id && "bg-brand-tint ring-1 ring-brand-soft",
            )}
          >
            <span aria-hidden="true">{item.icono}</span>
          </button>
        ))}
      </div>
      <p className="text-xs font-medium text-text-3" aria-live="polite">
        {buscando ? "Resultados" : etiquetaCategoria}
        {resultados.length > 0 ? ` · ${resultados.length}` : ""}
      </p>
      {resultados.length > 0 ? (
        <GrupoOpciones<string>
          opciones={opciones}
          valor={valor && opciones.includes(valor) ? valor : null}
          onCambio={onCambio}
          etiqueta={etiqueta}
          deshabilitado={deshabilitado}
          className="grid max-h-52 grid-cols-8 gap-0.5 overflow-y-auto overscroll-contain pr-0.5"
          renderOpcion={(opcion, props, marcada) => {
            const nombreEmoji = etiquetas.get(opcion) ?? opcion;
            return (
              <button
                {...props}
                aria-label={`Emoji: ${nombreEmoji}`}
                title={nombreEmoji}
                className={cn(
                  "flex h-9 min-w-0 items-center justify-center rounded-md text-2xl hover:bg-brand-tint focus-visible:bg-brand-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50",
                  marcada && "bg-brand-tint ring-1 ring-primary",
                )}
              >
                <span aria-hidden="true">{opcion}</span>
              </button>
            );
          }}
        />
      ) : (
        <p role="status" className="py-6 text-center text-sm text-text-3">No hay emojis que coincidan.</p>
      )}
    </div>
  );
}

export function SelectorIconoFamilia({
  valor, onCambio, nombre, deshabilitado, ariaLabelledBy,
}: {
  valor: string | null;
  onCambio: (valor: string | null) => void;
  /** Nombre actual de la familia: colorea la vista previa y da contexto al selector. */
  nombre: string;
  deshabilitado?: boolean;
  ariaLabelledBy?: string;
}) {
  const [modo, setModo] = useState<ModoIconoFamilia>(() => modoDe(valor));
  const nombreFamilia = nombre.trim() || "la familia";

  function cambiarModo(siguiente: ModoIconoFamilia) {
    if (siguiente === modo) return;
    setModo(siguiente);
    if (siguiente === "ninguno") onCambio(null);
    else if (siguiente === "lista") { if (!esClaveIcono(valor)) onCambio(null); }
    else if (!esEmojiFamilia(valor)) onCambio(null);
  }

  return (
    <div className="space-y-3">
      <GrupoOpciones<ModoIconoFamilia>
        opciones={MODOS}
        valor={modo}
        onCambio={cambiarModo}
        etiqueta="Tipo de ícono"
        deshabilitado={deshabilitado}
        className="flex w-fit max-w-full gap-1 rounded-full border bg-muted p-1"
        renderOpcion={(opcion, props, marcada) => (
          <button
            {...props}
            aria-label={ETIQUETA_MODO[opcion]}
            className={cn(
              "min-h-9 rounded-full px-3 text-[13px] font-semibold text-text-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50",
              marcada ? "bg-card text-foreground shadow-sm" : "hover:text-foreground",
            )}
          >
            {opcion === "lista" ? "Lista" : opcion === "emoji" ? "Emoji" : "Sin ícono"}
          </button>
        )}
      />
      {modo === "lista" && (
        <SelectorIcono
          valor={esClaveIcono(valor) ? valor : null}
          onCambio={(clave) => { if (clave === null) { setModo("ninguno"); onCambio(null); } else onCambio(clave); }}
          nombre={nombre}
          deshabilitado={deshabilitado}
          ariaLabelledBy={ariaLabelledBy}
          ariaLabel="Ícono de la familia"
          descripcionSin="Elige un ícono de la lista."
          permitirSinIcono={false}
        />
      )}
      {modo === "emoji" && (
        <>
          <VistaPreviaIcono valor={esEmojiFamilia(valor) ? valor : null} />
          <SelectorEmojiFamilia
            valor={valor}
            onCambio={onCambio}
            etiqueta={`Emojis para ${nombreFamilia}`}
            deshabilitado={deshabilitado}
          />
        </>
      )}
      {modo === "ninguno" && <VistaPreviaIcono valor={null} />}
    </div>
  );
}
