import { QuickRepliesClient } from "@/components/settings/quick-replies-client";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function QuickRepliesSettingsPage() {
  await sesionParaPagina("/settings/quick-replies");
  return <QuickRepliesClient />;
}
