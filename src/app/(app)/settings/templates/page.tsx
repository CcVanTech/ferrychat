import { TemplatesClient } from "@/components/settings/templates-client";
import { sesionParaPagina } from "@/server/permisos/paginas";

export const dynamic = "force-dynamic";

export default async function TemplatesSettingsPage() {
  await sesionParaPagina("/settings/templates");
  return <TemplatesClient />;
}
