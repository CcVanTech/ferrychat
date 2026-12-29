"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { authClient } from "@/lib/auth/client";
import { errorDeCambio, validarCambio } from "@/lib/auth/cambio-de-contrasena";

/** 129 — Cambiar la contraseña propia: la actual y la nueva dos veces. */
export function CambiarContrasena({
  etiquetaActual = "Contraseña actual", onCambiada,
}: {
  etiquetaActual?: string;
  onCambiada?: () => void;
}) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setHecho(false);
    const falta = validarCambio({ actual, nueva, repetida });
    setError(falta);
    if (falta) return;
    setGuardando(true);
    const { error: fallo } = await authClient.changePassword({
      currentPassword: actual, newPassword: nueva, revokeOtherSessions: true,
    });
    setGuardando(false);
    if (fallo) {
      setError(errorDeCambio(fallo));
      return;
    }
    setActual("");
    setNueva("");
    setRepetida("");
    setHecho(true);
    onCambiada?.();
  }

  const campo = (id: string, etiqueta: string, valor: string, cambiar: (v: string) => void, autoComplete: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{etiqueta}</Label>
      <PasswordInput
        id={id}
        value={valor}
        autoComplete={autoComplete}
        className="max-sm:h-11"
        onChange={(e) => cambiar(e.target.value)}
      />
    </div>
  );

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      {campo("contrasena-actual", etiquetaActual, actual, setActual, "current-password")}
      {campo("contrasena-nueva", "Contraseña nueva", nueva, setNueva, "new-password")}
      {campo("contrasena-repetida", "Repite la contraseña nueva", repetida, setRepetida, "new-password")}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {hecho && (
        <p role="status" className="text-sm text-success-text">
          Contraseña cambiada. Se cerraron tus otras sesiones.
        </p>
      )}
      <Button type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Cambiar contraseña"}</Button>
    </form>
  );
}
