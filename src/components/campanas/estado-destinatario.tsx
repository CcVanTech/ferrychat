import { Ban, FileText, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ETIQUETA_MOTIVO } from "@/lib/campanas/motor";
import type { Contacto, Resultado } from "@/lib/campanas/tipos";

/** El motivo en palabras del negocio; con el contacto a mano, con su dato concreto. */
export function textoMotivo(resultado: Resultado, contacto?: Contacto): string {
  if (contacto && resultado.motivo === "frecuencia") return `Ya recibió ${contacto.campanasUltimos30Dias} este mes`;
  if (contacto && resultado.motivo === "dato_faltante" && !contacto.ciudad) return "Falta su ciudad";
  return ETIQUETA_MOTIVO[resultado.motivo!];
}

/** Qué le pasaría a un destinatario: siempre con texto e icono, no solo con color. */
export function EstadoDestinatario({ resultado, contacto }: { resultado: Resultado; contacto?: Contacto }) {
  const [Icono, variante, texto] =
    resultado.estado === "texto_libre" ? [MessageCircle, "success", "Recibe tu mensaje"] as const
    : resultado.estado === "plantilla" ? [FileText, "outline", "Recibe la plantilla"] as const
    : [Ban, "destructive", textoMotivo(resultado, contacto)] as const;
  return (
    <Badge variant={variante} className={resultado.estado === "plantilla" ? "gap-1.5 border-info-soft bg-info-tint text-info-text" : "gap-1.5"}>
      <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {texto}
    </Badge>
  );
}
