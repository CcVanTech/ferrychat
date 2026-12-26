"use client";

import { ArrowUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Contacto, Resultado } from "@/lib/campanas/tipos";
import { EstadoDestinatario, textoMotivo } from "./estado-destinatario";

/**
 * Burbuja con el texto exacto que quedaría en el historial. También muestra a
 * quien está fuera de la campaña, sin cambiar los destinatarios.
 */
export function VistaPrevia({ dentro, fuera, elegido, resultado, onElegir, onVolver }: {
  dentro: readonly Contacto[];
  fuera: readonly Contacto[];
  elegido: Contacto;
  resultado: Resultado;
  onElegir: (id: string) => void;
  /** Solo en pantallas estrechas: regresa a donde se estaba. */
  onVolver: () => void;
}) {
  const estaDentro = dentro.some((c) => c.id === elegido.id);
  const grupo = (titulo: string, lista: readonly Contacto[]) =>
    lista.length > 0 && (
      <optgroup label={titulo}>
        {lista.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </optgroup>
    );

  return (
    <div className="flex flex-col gap-2.5">
      <Button variant="outline" className="h-11 self-start lg:hidden" onClick={onVolver}>
        <ArrowUp className="h-4 w-4" aria-hidden /> Volver a donde estaba
      </Button>
      <Label htmlFor="destinatario-previa">Ver el mensaje de</Label>
      <Select id="destinatario-previa" className="[&_select]:h-11" value={elegido.id} onChange={(e) => onElegir(e.target.value)}>
        {grupo("En la campaña", dentro)}
        {grupo("Fuera de la campaña", fuera)}
      </Select>
      <div className="thread-bg flex min-h-48 flex-col justify-end rounded-2xl border p-3">
        {resultado.texto === null ? (
          <p className="self-center rounded-lg border bg-card px-3 py-2 text-center text-[13px] text-text-2">
            <strong className="block text-foreground">{elegido.nombre.split(" ")[0]} no recibiría nada</strong>
            {textoMotivo(resultado, elegido)}
          </p>
        ) : (
          <p data-testid="burbuja-previa" className="burbuja-out max-w-[92%] self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-sm border border-bubble-out-border bg-bubble-out px-3 py-2 text-[13.5px] leading-relaxed shadow-sm">
            {resultado.texto}
          </p>
        )}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        {estaDentro ? <EstadoDestinatario resultado={resultado} contacto={elegido} /> : <Badge variant="outline">Fuera de la campaña</Badge>}
        {!estaDentro && resultado.texto !== null && <p className="text-[13px] text-text-3">Así le llegaría si la agregas.</p>}
      </div>
    </div>
  );
}
