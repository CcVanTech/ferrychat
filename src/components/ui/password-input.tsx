"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Tipo del `<input>` según si la contraseña se ve. */
export function tipoDeContrasena(visible: boolean): "text" | "password" {
  return visible ? "text" : "password";
}

/** Etiqueta accesible del botón: dice lo que hará al pulsarse. */
export function etiquetaDeContrasena(visible: boolean): string {
  return visible ? "Ocultar contraseña" : "Mostrar contraseña";
}

/**
 * Campo de contraseña con ojo para mostrarla u ocultarla. No guarda el valor:
 * controlado o no, lo decide quien lo usa. `className` va al input.
 */
export function PasswordInput({
  className,
  disabled,
  ...props
}: Omit<React.ComponentPropsWithRef<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  const Icono = visible ? EyeOff : Eye;

  return (
    <div className="relative">
      <Input
        {...props}
        type={tipoDeContrasena(visible)}
        disabled={disabled}
        className={cn("pr-10", className)}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
        aria-label={etiquetaDeContrasena(visible)}
        aria-pressed={visible}
        className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-text-3 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 md:h-8 md:w-8"
      >
        <Icono className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  );
}
