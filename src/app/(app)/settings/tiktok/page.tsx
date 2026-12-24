import { notFound } from "next/navigation";
import { TiktokClient } from "@/components/settings/tiktok-client";
import { isChannelEnabled } from "@/server/channels/enabled";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function TiktokSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  if (!isChannelEnabled("tiktok")) notFound();
  await sesionParaPagina("/settings/tiktok");
  return <TiktokClient />;
}
