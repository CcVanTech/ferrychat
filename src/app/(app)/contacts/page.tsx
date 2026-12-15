import { ContactsClient } from "@/components/contacts/contacts-client";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default function ContactsPage() {
  return <ContactsClient pedidos={pedidosEnabled()} />;
}
