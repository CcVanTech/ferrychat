import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Botones en píldora, como los `.btn` de vocerocrm.com: semibold, apretados y
 * sin desplazamiento: al pasar el cursor cambia el tono y al presionar se
 * pronuncia (nada de `transform`). El principal lleva el acento
 * white-label; el `outline` es el fantasma de la landing (borde fino que se
 * oscurece al pasar).
 *
 * Sin modificadores de opacidad (`bg-primary/90`): Tailwind 3 no sabe
 * aplicarlos a un color `var(--x)` y descarta la regla en silencio.
 */
// Exportado para pintar un <Link> como botón (la guía de inicio): un botón
// que navega es un enlace, y un enlace no puede ser un <button>.
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold tracking-[-0.01em] transition-[color,background-color,border-color,transform,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 max-sm:min-h-11 max-sm:min-w-11",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-sm hover:bg-brand-hover active:bg-[color-mix(in_srgb,var(--accent-hover)_80%,black)]",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent active:bg-[color-mix(in_srgb,var(--bg-hover)_82%,var(--text))]",
        outline:
          "border border-border-strong bg-transparent text-foreground hover:border-foreground hover:bg-accent active:bg-[color-mix(in_srgb,var(--bg-hover)_82%,var(--text))]",
        ghost: "hover:bg-accent hover:text-accent-foreground active:bg-[color-mix(in_srgb,var(--bg-hover)_82%,var(--text))]",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:opacity-90 active:opacity-75",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
