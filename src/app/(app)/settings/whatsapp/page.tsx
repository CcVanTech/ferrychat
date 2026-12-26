import { WhatsappWizard } from "@/components/settings/whatsapp-wizard";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function WhatsappSettingsPage() {
  await sesionParaPagina("/settings/whatsapp");
  return <WhatsappWizard />;
}
