import { ContactsClient } from "@/components/contacts/contacts-client";
import { pedidosEnabled } from "@/server/orders/flag";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { permisosConsentimiento } from "@/server/permisos/consentimiento";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const session = await sesionParaPagina("/contacts");
  const [agenteIa, consentimiento] = await Promise.all([
    moduloAgenteActivado(session.organizationId), permisosConsentimiento(session),
  ]);
  return <ContactsClient pedidos={pedidosEnabled() && permite(session, "pedidos.ver")}
    agenteIa={agenteIa} consentimiento={consentimiento} />;
}
