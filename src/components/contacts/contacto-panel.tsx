"use client";

import { useState } from "react";
import Link from "next/link";
import { BotOff, MessageSquareText, Pencil, Plus, Shield } from "lucide-react";
import type { ContactDto } from "@/lib/types";
import { formatPhone } from "@/lib/utils";
import { avisoDeCedula } from "@/lib/datos-contacto";
import { formatMoneyCents } from "@/lib/money";
import { SOURCE_LABELS } from "@/server/contact-source";
import { PriorityBadge } from "@/components/pipeline/priority-picker";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Pestanas } from "@/components/ui/pestanas";
import { CajonDetalle } from "@/components/lista/cajon-detalle";
import { PedidosDeContacto } from "@/components/orders/pedidos-de-contacto";
import { DireccionesContacto } from "./direcciones-contacto";
import { ConsentimientoContacto } from "./consentimiento-contacto";

type PestanaContacto = "detalles" | "pedidos";

/**
 * Panel lateral de un contacto en Contactos. Con `PEDIDOS=on`, los pedidos
 * usan las mismas vistas que la Bandeja
 * (`PanelPedidos`) con el contacto ya elegido; el pedido nace sin chat aunque
 * el contacto tenga conversación.
 */
export function ContactoPanel({
  contacto, currency, retorno, pedidos, consentimiento, pestanaInicial = "detalles", onCerrar, onEditar, agenteIa = false,
  puedePrivacidad = false, onPrivacidad, abierto = true, onSalida,
}: {
  abierto?: boolean;
  onSalida?: () => void;
  puedePrivacidad?: boolean;
  onPrivacidad?: (disparador?: HTMLElement | null) => void;
  agenteIa?: boolean;
  contacto: ContactDto;
  pedidos: boolean;
  consentimiento: { ver: boolean; editar: boolean };
  /** Moneda de la organización (para formatear el saldo). */
  currency: string;
  retorno: React.RefObject<HTMLElement | null>;
  pestanaInicial?: PestanaContacto;
  onCerrar: () => void;
  onEditar: (c: ContactDto) => void;
}) {
  const [pestana, setPestana] = useState<PestanaContacto>(pestanaInicial);
  const [solicitud, setSolicitud] = useState<{ id: string | null; n: number; nuevo?: boolean } | null>(null);

  function nuevoPedido() {
    setPestana("pedidos");
    setSolicitud((s) => ({ id: null, n: (s?.n ?? 0) + 1, nuevo: true }));
  }

  const detalles = (
    <div className="space-y-4 px-[18px] py-4">
      <div className="flex flex-wrap items-center gap-2">
        {contacto.priority && <PriorityBadge value={contacto.priority} />}
        {contacto.stageName && <Badge variant="outline">{contacto.stageName}</Badge>}
        {contacto.archivedAt && <Badge variant="secondary">Archivado</Badge>}
        {agenteIa && contacto.aiPaused && (
          <Badge variant="warning" title="El agente no le responde a este contacto: lo atiendes tú">
            <BotOff className="mr-1 h-3 w-3" strokeWidth={1.8} /> Sin agente
          </Badge>
        )}
        {contacto.source?.source === "capturada" && (
          <Badge variant="secondary">{SOURCE_LABELS[contacto.source.value]}</Badge>
        )}
      </div>
      <dl className="contacto-datos text-sm">
        <div>
          <dt className="kicker">Teléfono</dt>
          <dd className="mt-0.5">{contacto.phone ? formatPhone(contacto.phone) : "Sin teléfono"}</dd>
        </div>
        {"cedula" in contacto && (
          <div>
            <dt className="kicker">Cédula o RUC</dt>
            <dd className="mt-0.5 tabular-nums">{contacto.cedula || "Sin cédula"}</dd>
            {avisoDeCedula(contacto.cedula) && <dd className="text-xs text-warning-text">{avisoDeCedula(contacto.cedula)}</dd>}
          </div>
        )}
        <div className="min-w-0">
          <dt className="kicker">Correo</dt>
          <dd className="mt-0.5 break-all">{contacto.email || "Sin correo"}</dd>
        </div>
        <div>
          <dt className="kicker">Ciudad</dt>
          <dd className="mt-0.5">{contacto.city || contacto.ciudad || "Sin ciudad"}</dd>
        </div>
        {contacto.saldoMinor != null && contacto.saldoMinor > 0 && (
          <div>
            <dt className="kicker">Saldo pendiente</dt>
            <dd className="mt-0.5 font-medium text-warning-text">
              {formatMoneyCents(contacto.saldoMinor, currency)}
            </dd>
          </div>
        )}
        <div>
          <dt className="kicker">Notas</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-text-2">{contacto.notes || "Sin notas"}</dd>
        </div>
      </dl>
      {/* 091 — Direcciones de entrega: crear, editar, eliminar y marcar principal. */}
      {consentimiento.ver && <ConsentimientoContacto contactoId={contacto.id} puedeEditar={consentimiento.editar} />}
      {pedidos && <DireccionesContacto contactId={contacto.id} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onEditar(contacto)}>
          <Pencil className="mr-1.5 h-4 w-4" aria-hidden /> Editar
        </Button>
        <Link href={`/inbox?contact=${contacto.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <MessageSquareText className="mr-1.5 h-4 w-4" aria-hidden /> Abrir conversación
        </Link>
      </div>
      {puedePrivacidad && onPrivacidad && (
        <div className="border-t pt-3">
          <p className="kicker text-text-3">Privacidad</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={(e) => onPrivacidad(e.currentTarget)}>
            <Shield className="mr-1.5 h-4 w-4" aria-hidden /> Privacidad y datos
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <CajonDetalle
      abierto={abierto}
      onSalida={onSalida}
      kicker="Contacto"
      titulo={contacto.name}
      onCerrar={onCerrar}
      retorno={retorno}
      sinDesplazamiento={pedidos}
    >
      {!pedidos ? detalles : <Pestanas
        className="flex min-h-0 flex-1 flex-col"
        variante="subrayada"
        etiqueta="Secciones del contacto"
        activa={pestana}
        onCambio={setPestana}
        acciones={
          <Button type="button" size="sm" variant="ghost" onClick={nuevoPedido}
            className="ml-auto mr-2 h-9 shrink-0 text-brand-text hover:bg-brand-tint">
            <Plus className="mr-1 h-4 w-4" strokeWidth={2} aria-hidden /> Nuevo pedido
          </Button>
        }
        pestanas={[
          { id: "detalles", etiqueta: "Detalles", clasePanel: "min-h-0 flex-1 overflow-y-auto", contenido: detalles },
          {
            id: "pedidos", etiqueta: "Pedidos", clasePanel: "min-h-0 flex-1 overflow-hidden",
            contenido: <PedidosDeContacto contactId={contacto.id} solicitud={solicitud} />,
          },
        ]}
      />}
    </CajonDetalle>
  );
}
