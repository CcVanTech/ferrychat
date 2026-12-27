import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DemoCampanas } from "@/components/campanas/demo-campanas";
import { getSessionOrNull } from "@/lib/auth/session";
import { isMockEnabled } from "@/lib/env";
import { puedeVerCampanas } from "@/lib/permisos/campanas";

/**
 * Spec 100 — Campañas simuladas dentro de la app autenticada y su AppShell.
 * No mezcla datos reales: lee
 * solo el almacén ficticio del navegador y no llama a la API ni a Meta.
 *
 * Solo existe con los mocks habilitados fuera de producción; en cualquier otro
 * caso responde 404. El layout de este segmento comprueba el candado antes de
 * autenticar, para que en producción o sin mocks la ruta sea 404 incluso sin
 * sesión.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Campañas · Simulación",
  robots: { index: false, follow: false },
};

export default async function CampaignsPage() {
  if (!isMockEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (session.efectivos?.perfil === "sin_asignar") redirect("/sin-acceso");
  // Como cualquier página prohibida: solo propietario y perfil Admin.
  if (!puedeVerCampanas(session.role, session.efectivos)) notFound();
  return <DemoCampanas />;
}
