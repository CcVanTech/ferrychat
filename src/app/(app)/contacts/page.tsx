import { ContactsClient } from "@/components/contacts/contacts-client";
import { pedidosEnabled } from "@/server/orders/flag";
import { getSessionOrNull } from "@/lib/auth/session";
import { moduloAgenteActivado } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const session = await getSessionOrNull();
  const agenteIa = session ? await moduloAgenteActivado(session.organizationId) : false;
  return <ContactsClient pedidos={pedidosEnabled()} agenteIa={agenteIa} />;
}
