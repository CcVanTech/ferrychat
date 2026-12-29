"use client";

import { CambiarContrasena } from "@/components/settings/cambiar-contrasena";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/client";
import { vaciarCachesCliente } from "@/lib/cache-cliente";

export function CrearContrasena() {
  async function salir() {
    await signOut();
    vaciarCachesCliente();
    window.location.assign("/login");
  }
  return (
    <div className="space-y-3">
      <CambiarContrasena etiquetaActual="Contraseña temporal" onCambiada={() => window.location.assign("/")} />
      <Button variant="ghost" onClick={() => void salir()}>Cerrar sesión</Button>
    </div>
  );
}
