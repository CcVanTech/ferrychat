import { cn } from "@/lib/utils";
import { CLASES_PALETA, inicialesDe, paletaDe } from "@/lib/monograma";

/**
 * Vista previa de un artículo. Con `imagenUrl` pinta la foto; sin ella, un
 * monograma (iniciales sobre un mosaico de color estable derivado del nombre).
 * Hoy nadie pasa `imagenUrl`: el artículo todavía no tiene foto.
 *
 * Es decorativa: el nombre del artículo siempre va al lado, así que no
 * aporta nada a un lector de pantalla.
 */

export type TamanoMiniatura = "xs" | "sm" | "lg";

const TAMANOS: Record<TamanoMiniatura, string> = {
  xs: "h-10 w-10 shrink-0 rounded-md text-[13px]",
  sm: "h-14 w-14 shrink-0 rounded-lg text-lg",
  lg: "aspect-[4/3] w-full border-0 border-b text-4xl",
};

export function MiniaturaArticulo({
  nombre,
  imagenUrl,
  tamano,
  className,
}: {
  nombre: string;
  imagenUrl?: string | null;
  tamano: TamanoMiniatura;
  className?: string;
}) {
  const base = cn("relative flex select-none items-center justify-center overflow-hidden border", TAMANOS[tamano], className);
  if (imagenUrl) {
    return (
      <span aria-hidden className={cn(base, "border-border bg-secondary")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la foto vendrá de un almacén propio; sin optimizador */}
        <img src={imagenUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn(base, "font-bold tracking-tight", CLASES_PALETA[paletaDe(nombre)])}>
      {inicialesDe(nombre)}
    </span>
  );
}
