"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { textoTamano, validarSeleccion } from "@/lib/csv-archivo";
import { cn } from "@/lib/utils";

type Acciones = {
  deshabilitado: boolean;
  onArchivo: (archivo: File) => void;
  onRechazo: (motivo: string) => void;
};

/** Los eventos del selector, sin React, para poder probarlos. */
export function eventosDeArchivo({ deshabilitado, onArchivo, onRechazo }: Acciones) {
  const recibir = (archivos: ArrayLike<File> | null | undefined) => {
    if (deshabilitado || !archivos) return;
    const r = validarSeleccion(archivos);
    if (!r) return;
    if (r.ok) onArchivo(r.archivo);
    else onRechazo(r.error);
  };
  return {
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const archivos = Array.from(e.target.files ?? []);
      // Se limpia para que elegir el MISMO archivo, ya corregido, vuelva a avisar.
      e.target.value = "";
      recibir(archivos);
    },
    // Sin esto el navegador abre el archivo soltado y se pierde la pantalla.
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      recibir(e.dataTransfer.files);
    },
  };
}

/** 131 — Elegir o arrastrar un CSV. El `<input>` nativo queda oculto: manda el botón. */
export function SelectorArchivo({
  nombreAccesible, archivo, leyendo = false, deshabilitado = false, error, onArchivo, onRechazo,
}: {
  nombreAccesible: string;
  archivo: { name: string; size: number } | null;
  leyendo?: boolean;
  deshabilitado?: boolean;
  error?: string | null;
  onArchivo: (archivo: File) => void;
  onRechazo: (motivo: string) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  const bloqueado = deshabilitado || leyendo;
  const eventos = eventosDeArchivo({ deshabilitado: bloqueado, onArchivo, onRechazo });

  return (
    <div>
      <div
        onDragOver={(e) => { eventos.onDragOver(e); if (!bloqueado) setEncima(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false); }}
        onDrop={(e) => { setEncima(false); eventos.onDrop(e); }}
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-4 text-center",
          encima && "border-primary bg-accent",
          error && "border-danger-text"
        )}
      >
        <input
          ref={entrada}
          type="file"
          accept=".csv,text/csv,text/plain"
          aria-label={nombreAccesible}
          aria-hidden
          tabIndex={-1}
          className="sr-only"
          disabled={bloqueado}
          onChange={eventos.onChange}
        />
        {archivo ? <FileSpreadsheet className="h-6 w-6 text-muted-foreground" aria-hidden /> : <Upload className="h-6 w-6 text-muted-foreground" aria-hidden />}
        {archivo && (
          <p className="max-w-full text-sm">
            <span className="break-all font-semibold">{archivo.name}</span>{" "}
            <span className="text-muted-foreground">· {textoTamano(archivo.size)}</span>
          </p>
        )}
        <Button type="button" variant="outline" size="sm" disabled={bloqueado} onClick={() => entrada.current?.click()}>
          {archivo ? "Cambiar archivo" : "Elegir archivo CSV"}
        </Button>
        {leyendo
          ? <p role="status" className="text-xs text-muted-foreground">Revisando el archivo…</p>
          : !archivo && <p className="text-xs text-muted-foreground max-sm:hidden">o arrástralo aquí</p>}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger-text">{error}</p>}
    </div>
  );
}
