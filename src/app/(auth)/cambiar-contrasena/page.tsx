import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cambioDeContrasenaPendiente, getSessionOrNull } from "@/lib/auth/session";
import { CrearContrasena } from "./crear-contrasena";

export const dynamic = "force-dynamic";

/** 129 — Única pantalla de quien entra con una contraseña temporal. */
export default async function CambiarContrasenaPage() {
  if (!(await cambioDeContrasenaPendiente(await headers()))) {
    redirect((await getSessionOrNull()) ? "/" : "/login");
  }
  return (
    <Card className="shadow-md">
      <CardHeader>
        <CardTitle>Crea tu contraseña</CardTitle>
        <CardDescription>La que te dieron es temporal. Elige una tuya para continuar.</CardDescription>
      </CardHeader>
      <CardContent>
        <CrearContrasena />
      </CardContent>
    </Card>
  );
}
