import { ContactsClient } from "@/components/contacts/contacts-client";
import { pedidosEnabled } from "@/server/orders/flag";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { moduloAgenteActivado } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const session = await sesionParaPagina("/contacts");
  const agenteIa = await moduloAgenteActivado(session.organizationId);
  return <ContactsClient pedidos={pedidosEnabled() && permite(session, "pedidos.ver")} agenteIa={agenteIa} />;
}
