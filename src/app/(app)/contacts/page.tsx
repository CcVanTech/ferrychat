import { Contactos } from "@/components/ferrychat-contactos/contactos";
import { getSessionOrNull } from "@/lib/auth/session";
import { sesionPuede } from "@/server/business";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const session = await getSessionOrNull();
  const ventas = session ? await sesionPuede(session, "resultados") : false;
  return <Contactos pedidos={pedidosEnabled()} ventas={ventas} />;
}
