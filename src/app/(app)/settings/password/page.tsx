import { CambiarContrasena } from "@/components/settings/cambiar-contrasena";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function PasswordSettingsPage() {
  await sesionParaPagina("/settings/password");
  return (
    <div className="max-w-sm space-y-4">
      <h3 className="text-base font-bold tracking-tight">Contraseña</h3>
      <CambiarContrasena />
    </div>
  );
}
