import { redirect } from "next/navigation";
import { SettingsNav } from "@/components/settings/settings-nav";
import { getSessionOrNull } from "@/lib/auth/session";
import { argumentosDeAjustes } from "@/lib/nav";
import { modulosDelMenu } from "@/server/modulos-del-menu";
import { redirigirSinSesion } from "@/server/auth/sin-sesion";
import { tienePerfil } from "@/server/permisos/politica";

// La bandera se lee en cada petición: si esto se resolviera al construir, la
// imagen quedaría con la agenda apagada para siempre y encenderla en la
// plataforma no haría nada.
export const dynamic = "force-dynamic";

export default async function SettingsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // 069 — Ajustes → API solo existe con la bandera y para quien configura.
  // El rol baja también a la navegación: quien configura conserva el enlace
  // a Agente aunque el grupo «Inteligencia artificial» esté oculto.
  const sesion = await getSessionOrNull();
  if (!sesion) return redirigirSinSesion();
  if (!tienePerfil(sesion)) redirect("/sin-acceso");
  const ajustes = argumentosDeAjustes(
    await modulosDelMenu(sesion.organizationId),
    sesion.role,
    sesion.efectivos?.permitidos,
  );
  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-4 py-3 sm:px-6 sm:py-4">
        <h2 className="text-[17px] font-bold tracking-tight">Configuración</h2>
      </header>
      {/* En móvil las pestañas van arriba (en fila), no como columna lateral. */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <SettingsNav {...ajustes} />
        <div className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
