import { ContactsClient } from "@/components/contacts/contacts-client";
import { pedidosEnabled } from "@/server/orders/flag";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { permisosConsentimiento } from "@/server/permisos/consentimiento";
import { puedeExportarContactos } from "@/server/contactos-acceso";
import { puedeUsarPrivacidad } from "@/server/privacidad/guardia";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const session = await sesionParaPagina("/contacts");
  const [agenteIa, consentimiento, verSaldo, puedeEnviarPlantilla] = await Promise.all([
    moduloAgenteActivado(session.organizationId), permisosConsentimiento(session),
    Promise.resolve(permite(session, "pedidos.ver")),
    Promise.resolve(permite(session, "conversaciones.responder")),
  ]);
  return <ContactsClient pedidos={pedidosEnabled() && permite(session, "pedidos.ver")}
    agenteIa={agenteIa} consentimiento={consentimiento}
    puedeVerSaldo={verSaldo} puedeEnviarPlantilla={puedeEnviarPlantilla}
    puedePrivacidad={puedeUsarPrivacidad(session)}
    puedeExportar={puedeExportarContactos(session)} />;
}
