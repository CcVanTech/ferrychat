import { notFound } from "next/navigation";
import { MessengerClient } from "@/components/settings/messenger-client";
import { isChannelEnabled } from "@/server/channels/enabled";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function MessengerSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  if (!isChannelEnabled("messenger")) notFound();
  await sesionParaPagina("/settings/messenger");
  return <MessengerClient />;
}
