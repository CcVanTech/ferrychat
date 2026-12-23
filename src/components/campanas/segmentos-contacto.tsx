"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { alternarValor } from "@/components/ui/chip-filtro";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import type { Audiencia, Contacto } from "@/lib/campanas/tipos";

/** Los segmentos de UN contacto (puede estar en varios). Se aplica a las audiencias; el borrador de campaña no se toca. */
export function SegmentosContacto({ contacto, audiencias, onGuardar, onCerrar }: {
  contacto: Contacto;
  audiencias: readonly Audiencia[];
  onGuardar: (ids: string[]) => void;
  onCerrar: () => void;
}) {
  const [ids, setIds] = useState(() => audiencias.filter((a) => a.contactoIds.includes(contacto.id)).map((a) => a.id));
  return (
    <DialogoModal etiquetadoPor="titulo-segmentos" onCerrar={onCerrar} cerrarConFondo={false} className="max-w-md">
      <div className="p-5">
        <h3 id="titulo-segmentos" className="font-semibold">Segmentos de {contacto.nombre}</h3>
        <p className="mt-1 text-[13px] text-text-2">Se guardan en las audiencias al aplicar. Si la campaña usa una de ellas, sus destinatarios cambian.</p>
        <ul className="mt-2">
          {audiencias.map((a) => (
            <li key={a.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <CasillaSeleccion checked={ids.includes(a.id)} etiqueta={a.nombre} onChange={() => setIds((v) => alternarValor(v, a.id))} />
                {a.nombre}
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" className="h-11" onClick={onCerrar}>Cancelar</Button>
          <Button className="h-11" onClick={() => onGuardar(ids)}>Aplicar segmentos</Button>
        </div>
      </div>
    </DialogoModal>
  );
}
