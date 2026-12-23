import { Badge } from "@/components/ui/badge";
import { ETIQUETA_MOTIVO } from "@/lib/campanas/motor";
import type { Resultado } from "@/lib/campanas/tipos";

/** Qué le pasaría a un destinatario: siempre con texto, no solo con color. */
export function EstadoDestinatario({ resultado }: { resultado: Resultado }) {
  if (resultado.estado === "texto_libre") return <Badge variant="success">Texto libre · ventana abierta</Badge>;
  if (resultado.estado === "plantilla") return <Badge variant="warning">Plantilla simulada · fuera de 24 h</Badge>;
  return <Badge variant="destructive">Excluido · {ETIQUETA_MOTIVO[resultado.motivo!]}</Badge>;
}
