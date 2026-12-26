import { notFound } from "next/navigation";
import { AppLayout } from "@/components/app-layout-server";
import { isMockEnabled } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Spec 100 — El candado de simulación se decide antes de pedir sesión: sin
 * `WA_MOCK_ENABLED=true` fuera de producción, `/campaigns` responde 404 y no
 * revela que la ruta existe redirigiendo al login. Con el candado abierto,
 * reutiliza el mismo AppShell y la misma sesión que el resto de la app.
 */
export default function CampaignsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (!isMockEnabled()) notFound();
  return <AppLayout>{children}</AppLayout>;
}
