import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Selector nativo con el vestido de un campo (y, si se quiere, de un botón).
 *
 * Se mantiene el `<select>` real debajo: en el teléfono abre la rueda del
 * sistema, el teclado y la accesibilidad funcionan sin código propio y un
 * formulario lo envía solo. Lo único que se reemplaza es la flecha del
 * navegador (`appearance-none`) por un `ChevronDown` que sí se puede alinear
 * y separar del borde.
 *
 * `className` va al contenedor, no al campo: ahí viven las clases de
 * disposición (`w-full`, `flex-1`, `max-w-xs`, `mt-1`). El estilo visual lo
 * decide `size`/`variant`; así ningún sitio vuelve a inventar su propio
 * `h-9 rounded-md border…`.
 */
export type SelectSize = "default" | "sm" | "xs" | "chip";
export type SelectVariant = "campo" | "chip";

const BASE =
  "w-full appearance-none rounded-md border text-foreground transition-[border-color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTES: Record<SelectVariant, string> = {
  campo:
    "border-input bg-background shadow-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft",
  // Dentro de una fila apretada: borde más marcado y el anillo separado de
  // `ui/button`, que se lee mejor cuando no hay borde que cambie de color.
  chip: "border-border-strong bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
};

const TAMANOS: Record<SelectSize, string> = {
  default: "h-9 max-sm:h-11 pl-3 pr-9 text-sm",
  sm: "h-[34px] pl-2.5 pr-8 text-[13px] font-semibold",
  xs: "h-8 pl-2 pr-7 text-[13px]",
  chip: "py-1.5 pl-2 pr-7 text-[13px]",
};

const ICONOS: Record<SelectSize, string> = {
  default: "right-2.5 h-4 w-4",
  sm: "right-2 h-3.5 w-3.5",
  xs: "right-1.5 h-3.5 w-3.5",
  chip: "right-1.5 h-3.5 w-3.5",
};

/** Las clases del campo, para un disparador que no es un `<select>` (p. ej. un botón que abre un buscador). */
export function clasesSelect({
  size = "default",
  variant = "campo",
}: { size?: SelectSize; variant?: SelectVariant } = {}) {
  return cn(BASE, VARIANTES[variant], TAMANOS[size]);
}

export type SelectProps = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "size"
> & {
  size?: SelectSize;
  variant?: SelectVariant;
  /** Clases de disposición del contenedor (ancho, márgenes, flex). */
  className?: string;
};

export function Select({
  className,
  size = "default",
  variant = "campo",
  ...props
}: SelectProps) {
  return (
    <div className={cn("relative", className)}>
      <select className={clasesSelect({ size, variant })} {...props} />
      <ChevronDown
        aria-hidden
        strokeWidth={1.8}
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-text-3",
          ICONOS[size]
        )}
      />
    </div>
  );
}
