"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PLANTILLAS } from "@/lib/campanas/datos-ficticios";
import { variablesDesconocidas, type Variable } from "@/lib/campanas/motor";
import type { Campana } from "@/lib/campanas/tipos";

const DATOS: [Variable, string][] = [["primer_nombre", "Primer nombre"], ["nombre", "Nombre completo"], ["ciudad", "Ciudad"]];

export function PasoMensaje({ campana, onCambiar }: { campana: Campana; onCambiar: (campana: Campana) => void }) {
  const desconocidas = variablesDesconocidas(campana.mensaje);

  function insertar(variable: Variable) {
    const campo = document.getElementById("mensaje-campana") as HTMLTextAreaElement | null;
    const desde = campo?.selectionStart ?? campana.mensaje.length;
    const hasta = campo?.selectionEnd ?? desde;
    const marca = `{{${variable}}}`;
    onCambiar({ ...campana, mensaje: campana.mensaje.slice(0, desde) + marca + campana.mensaje.slice(hasta) });
    requestAnimationFrame(() => {
      campo?.focus();
      campo?.setSelectionRange(desde + marca.length, desde + marca.length);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Label htmlFor="mensaje-campana">Tu mensaje</Label>
        <Textarea id="mensaje-campana" rows={5} maxLength={1024} className="mt-1.5" value={campana.mensaje}
          aria-describedby="ayuda-mensaje" aria-invalid={desconocidas.length > 0}
          onChange={(e) => onCambiar({ ...campana, mensaje: e.target.value })} />
        <p id="ayuda-mensaje" className="mt-1 text-[13px] text-text-3">Lo reciben quienes te escribieron en las últimas 24 horas.</p>
        {desconocidas.length > 0 && (
          <p role="alert" className="mt-1 text-[13px] text-danger-text">Variables que no existen: {desconocidas.map((v) => `{{${v}}}`).join(", ")}.</p>
        )}
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold" id="titulo-datos">Insertar un dato del cliente</p>
        <div role="group" aria-labelledby="titulo-datos" className="flex flex-wrap gap-2">
          {DATOS.map(([v, etiqueta]) => (
            <Button key={v} variant="outline" className="h-11" onClick={() => insertar(v)}>
              <Plus className="h-4 w-4" aria-hidden /> {etiqueta}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3 border-t pt-4">
        <p className="text-sm font-semibold">Qué hacer sin conversación en 24 h</p>
        <GrupoChipsFiltro
          etiqueta="Qué hacer sin conversación en 24 h"
          className="gap-y-3"
          opciones={[{ valor: "plantilla", etiqueta: "Usar una plantilla" }, { valor: "omitir", etiqueta: "No enviarles" }]}
          valor={campana.fueraDeVentana}
          onCambio={(v) => v && onCambiar({ ...campana, fueraDeVentana: v })}
        />
        {campana.fueraDeVentana === "plantilla" && (
          <div>
            <Label htmlFor="plantilla-campana">Plantilla simulada</Label>
            <Select id="plantilla-campana" className="mt-1 max-w-sm [&_select]:h-11" value={campana.plantillaId} onChange={(e) => onCambiar({ ...campana, plantillaId: e.target.value })}>
              {PLANTILLAS.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Select>
            <p className="mt-1 text-[13px] text-text-3">{PLANTILLAS.find((p) => p.id === campana.plantillaId)?.cuerpo}</p>
          </div>
        )}
        <p className="mt-1 text-sm font-semibold">Máximo de campañas por cliente al mes</p>
        <GrupoChipsFiltro
          etiqueta="Máximo de campañas por cliente al mes"
          opciones={["1", "2", "3", "4"].map((n) => ({ valor: n, etiqueta: n }))}
          chipClassName="min-w-11 justify-center"
          valor={String(campana.topeMensual)}
          onCambio={(v) => v && onCambiar({ ...campana, topeMensual: Number(v) })}
        />
        <p className="text-[13px] text-text-3">Cuenta también las simulaciones guardadas aquí. Es una política propia, no un límite de Meta. Siempre se excluye a quien pidió la baja o no aceptó promociones.</p>
      </div>
    </div>
  );
}
