import { Contactos } from "@/components/ferrychat-contactos/contactos";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default function ContactsPage() {
  return <Contactos pedidos={pedidosEnabled()} />;
}
