"use client";

import { signOut } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";

export function CerrarSesion() {
  return <Button onClick={async () => { await signOut(); window.location.assign("/login"); }}>Cerrar sesión</Button>;
}
