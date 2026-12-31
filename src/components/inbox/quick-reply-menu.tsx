"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { nombreDeRespuesta, rellenarVariables, type RespuestaRapida } from "@/lib/respuestas-rapidas";
import { cn } from "@/lib/utils";

export type CargaRespuestas =
  | { estado: "cargando" }
  | { estado: "error" }
  | { estado: "lista"; respuestas: RespuestaRapida[]; puedeEditar: boolean };

export function QuickReplyMenu({
  id,
  opciones,
  activa,
  carga,
  contacto,
  chatRef,
  buscador,
  onElegir,
  onActiva,
  onReintentar,
}: {
  id: string;
  opciones: RespuestaRapida[];
  activa: number;
  carga: CargaRespuestas;
  contacto: string;
  chatRef: RefObject<HTMLDivElement | null>;
  buscador?: ReactNode;
  onElegir: (r: RespuestaRapida) => void;
  onActiva: (i: number) => void;
  onReintentar: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  // El panel termina antes de la fila del botón y solo crece hasta el borde visible del
  // hilo. El teclado virtual achica ese espacio; la lista se desplaza dentro.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const ancla = menu?.offsetParent;
    const chat = chatRef.current;
    if (!menu || !(ancla instanceof HTMLElement) || !chat) return;
    const viewport = window.visualViewport;
    function ajustar() {
      if (!menu || !ancla || !chat) return;
      const escala = Number(getComputedStyle(menu).getPropertyValue("--escala")) || 1;
      const limite = Math.max(chat.getBoundingClientRect().top, viewport?.offsetTop ?? 0);
      const espacio = (ancla.getBoundingClientRect().top - limite) / escala - 8;
      menu.style.setProperty("--alto-respuestas", `${Math.max(0, espacio)}px`);
    }
    const observador = new ResizeObserver(ajustar);
    observador.observe(chat);
    if (ancla.parentElement) observador.observe(ancla.parentElement);
    viewport?.addEventListener("resize", ajustar);
    viewport?.addEventListener("scroll", ajustar);
    ajustar();
    return () => {
      observador.disconnect();
      viewport?.removeEventListener("resize", ajustar);
      viewport?.removeEventListener("scroll", ajustar);
    };
  }, [chatRef]);

  useEffect(() => {
    listaRef.current?.children[activa]?.scrollIntoView({ block: "nearest" });
  }, [activa, opciones]);

  return (
    <div
      ref={menuRef}
      id={id}
      role={buscador ? "dialog" : undefined}
      aria-label={buscador ? "Respuestas rápidas" : undefined}
      data-testid="menu-respuestas-rapidas"
      className="absolute bottom-full left-0 right-0 z-30 sm:left-auto sm:w-full mb-2 flex max-h-[min(320px,var(--alto-respuestas,50dvh))] flex-col overflow-hidden rounded-xl border border-border-strong bg-popover text-popover-foreground shadow-lg sm:max-w-md"
    >
      {buscador ? (
        <div className="shrink-0 border-b p-2">{buscador}</div>
      ) : (
        <p className="shrink-0 border-b px-3 py-2 text-xs font-semibold text-text-2">Respuestas rápidas</p>
      )}
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        {carga.estado === "cargando" ? (
          <SkeletonRegion texto="Cargando respuestas rápidas…" className="space-y-2 px-3 py-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-2/3" />
          </SkeletonRegion>
        ) : carga.estado === "error" ? (
          <div className="px-3 py-2">
            <p role="status" className="text-sm text-destructive">No se pudieron cargar las respuestas.</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onReintentar}>
              Reintentar
            </Button>
          </div>
        ) : carga.respuestas.length === 0 ? (
          <div className="px-3 py-2 text-sm">
            <p role="status" className="text-text-2">Aún no hay respuestas rápidas.</p>
            {carga.puedeEditar && (
              <Link
                href="/settings/quick-replies"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3 text-brand-ink")}
              >
                Crearlas en Ajustes →
              </Link>
            )}
          </div>
        ) : opciones.length === 0 ? (
          <p role="status" className="px-3 py-3 text-sm text-text-2">Ninguna respuesta coincide.</p>
        ) : (
          <ul ref={listaRef} id={`${id}-lista`} role="listbox" aria-label="Respuestas rápidas" className="divide-y">
            {opciones.map((r, i) => (
              <li
                key={r.id}
                id={`${id}-opcion-${i}`}
                role="option"
                aria-selected={i === activa}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onElegir(r)}
                onMouseEnter={() => onActiva(i)}
                className={cn(
                  "flex min-h-[var(--area-seleccion,44px)] cursor-pointer flex-col gap-0.5 px-3 py-2",
                  i === activa ? "bg-brand-tint" : "hover:bg-subtle"
                )}
              >
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className={cn("min-w-0 break-words text-sm font-semibold", i === activa && "text-brand-text")}>
                    {nombreDeRespuesta(r.atajo)}
                  </span>
                  <span className="min-w-0 truncate font-mono text-xs text-text-3">/{r.atajo}</span>
                </div>
                <span className="line-clamp-2 whitespace-pre-line break-words text-[13px] text-text-2">
                  {rellenarVariables(r.texto, contacto)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
