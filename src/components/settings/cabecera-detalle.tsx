import type { ReactNode } from "react";

/** 123 — Título del cajón de Equipo: avatar opcional, nombre y una línea secundaria. */
export function CabeceraDetalle({ avatar, nombre, detalle }: { avatar?: ReactNode; nombre: string; detalle: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      {avatar}
      <span className="min-w-0">
        <span className="block break-words">{nombre}</span>
        <span className="block break-all text-sm font-normal text-muted-foreground">{detalle}</span>
      </span>
    </span>
  );
}
