import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoCampanas } from "@/components/campanas/demo-campanas";
import { isMockEnabled } from "@/lib/env";

/**
 * Spec 100 — Prototipo de Campañas con datos ficticios. Solo existe con
 * WA_MOCK_ENABLED=true fuera de producción; en otro caso es 404. No usa sesión,
 * base de datos ni API: no hay nada que proteger ni nada que enviar.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Campañas · Simulación", robots: { index: false, follow: false } };

export default function PaginaDemoCampanas() {
  if (!isMockEnabled()) notFound();
  return <DemoCampanas />;
}
