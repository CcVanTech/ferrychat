"use client";

import { useId } from "react";
import {
  ETIQUETA_MODALIDAD_COBRO, OPCIONES_DE_COBRO, MENSAJE_DESPACHO_CON_SALDO,
  modalidadDeCobroSchema, type ModalidadDeCobro,
} from "@/lib/modalidades-cobro";

const DESCRIPCION: Record<ModalidadDeCobro, string> = {
  anticipado: MENSAJE_DESPACHO_CON_SALDO,
  credito: "Permite despachar con saldo. Puedes fijar una fecha de seguimiento interno.",
  contraentrega: "Permite despachar con saldo. La etiqueta solo lleva instrucciones de cobro si las marcas al imprimir.",
};

/** Control sin persistencia propia: el formulario anfitrión carga y guarda el valor. */
export function SelectorModalidadCobro({ alcance, valor, deshabilitado, ayudaDeDespachoVigente = true, alCambiar }: {
  alcance: "negocio" | "pedido";
  valor: ModalidadDeCobro | null;
  deshabilitado?: boolean;
  /** La ayuda de pago anticipado solo aplica si el pedido aún se puede despachar. */
  ayudaDeDespachoVigente?: boolean;
  alCambiar: (valor: ModalidadDeCobro) => void;
}) {
  const id = useId();
  // En Ajustes el título visible es el `legend` del formulario; el label queda solo para el nombre accesible.
  const ayuda = valor === "anticipado" && !ayudaDeDespachoVigente
    ? null
    : valor ? DESCRIPCION[valor] : "Elige cómo se cobrará el pedido.";
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={alcance === "negocio" ? "sr-only" : "block text-sm font-medium"}>
        {alcance === "negocio" ? "Modalidad predeterminada de cobro" : "Modalidad de cobro del pedido"}
      </label>
      <select
        id={id}
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        value={valor ?? ""}
        disabled={deshabilitado}
        onChange={(e) => {
          const elegida = modalidadDeCobroSchema.safeParse(e.currentTarget.value);
          if (elegida.success) alCambiar(elegida.data);
        }}
      >
        <option value="" disabled>Sin modalidad configurada</option>
        {OPCIONES_DE_COBRO.map((opcion) => (
          <option key={opcion} value={opcion}>{ETIQUETA_MODALIDAD_COBRO[opcion]}</option>
        ))}
      </select>
      {ayuda && (
        <p id={`${id}-ayuda`} className="text-sm text-muted-foreground">
          {alcance === "negocio" && <>El valor predeterminado solo se aplica a pedidos nuevos. </>}
          {ayuda}
        </p>
      )}
    </div>
  );
}
