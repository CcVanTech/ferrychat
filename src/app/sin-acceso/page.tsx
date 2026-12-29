import { redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { tienePerfil } from "@/server/permisos/politica";
import { CerrarSesion } from "@/components/cerrar-sesion";

export default async function SinAcceso() {
  const sesion = await getSessionOrNull();
  if (!sesion) redirect("/login");
  if (tienePerfil(sesion)) redirect("/");
  return (
    <main className="mx-auto max-w-lg space-y-4 p-8">
      <h1 className="text-xl font-semibold">Tu cuenta no tiene acceso al negocio</h1>
      <p>Pide al propietario que revise tu perfil. No se ha cerrado tu sesión.</p>
      <CerrarSesion />
    </main>
  );
}
