"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { ErrorDeImagen, reducirImagen } from "@/lib/inventario-imagen-cliente";
import type { AparienciaArticulo } from "@/lib/inventario-apariencia";
import { cn } from "@/lib/utils";

/**
 * 081 — Foto de artículo en la interfaz. Cualquier miembro puede agregar,
 * cambiar o quitar la foto. El archivo se reduce en el navegador (≤ 640 px,
 * WebP/JPEG) antes de subirlo; el servidor vuelve a validar.
 */

const ACEPTA = "image/jpeg,image/png,image/webp";

type Resultado = { ok: true } | { ok: false; mensaje: string };

function mensajeDeEstado(status: number | null): string {
  if (status === 429) return "Demasiadas subidas seguidas. Espera un momento.";
  if (status === 413) return "La foto es demasiado grande.";
  if (status === 422) return "El servidor no aceptó esa imagen. Prueba con otra foto.";
  if (status === 404) return "El artículo ya no existe.";
  return "No se pudo subir la foto. Intenta de nuevo.";
}

/** Sube un archivo ya reducido como foto del artículo. */
export async function subirFotoDeArticulo(itemId: string, foto: Blob): Promise<Resultado> {
  const response = await fetch(`/api/inventory/${encodeURIComponent(itemId)}/image`, {
    method: "PUT",
    headers: { "content-type": foto.type || "application/octet-stream" },
    body: foto,
  }).catch(() => null);
  return response?.ok ? { ok: true } : { ok: false, mensaje: mensajeDeEstado(response?.status ?? null) };
}

/** Etapas visibles de la carga de una foto: elegir → reducir → subir. */
export type FaseFoto = "reduciendo" | "subiendo";
export const TEXTO_FASE: Record<FaseFoto, string> = { reduciendo: "Reduciendo…", subiendo: "Subiendo…" };

/** Reduce y sube el archivo elegido, avisando de cada etapa. */
export async function reducirYSubir(itemId: string, archivo: File, onFase?: (fase: FaseFoto) => void): Promise<Resultado> {
  try {
    onFase?.("reduciendo");
    const reducida = await reducirImagen(archivo);
    onFase?.("subiendo");
    return await subirFotoDeArticulo(itemId, reducida);
  } catch (error) {
    return { ok: false, mensaje: error instanceof ErrorDeImagen ? error.message : "No se pudo preparar la foto." };
  }
}

async function quitarFotoDeArticulo(itemId: string): Promise<Resultado> {
  const response = await fetch(`/api/inventory/${encodeURIComponent(itemId)}/image`, { method: "DELETE" }).catch(() => null);
  return response?.ok ? { ok: true } : { ok: false, mensaje: "No se pudo quitar la foto. Intenta de nuevo." };
}

/** Acción discreta «Agregar foto» para la tarjeta de un artículo sin foto. */
export function BotonAgregarFoto({
  itemId,
  nombre,
  onCambio,
  className,
}: {
  itemId: string;
  nombre: string;
  onCambio: () => void;
  className?: string;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  async function elegida(archivo: File | undefined) {
    if (!archivo) return;
    setOcupado(true);
    setError("");
    const r = await reducirYSubir(itemId, archivo);
    setOcupado(false);
    if (r.ok) onCambio();
    else setError(r.mensaje);
  }

  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept={ACEPTA}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = "";
          void elegida(archivo);
        }}
      />
      <button
        type="button"
        disabled={ocupado}
        title={error || "Agregar foto"}
        aria-label={error ? `${error} Reintentar: agregar foto de ${nombre}` : `Agregar foto de ${nombre}`}
        onClick={(e) => { e.stopPropagation(); entrada.current?.click(); }}
        className={cn(
          "grid h-9 w-9 place-items-center rounded-md text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50 md:h-8 md:w-8",
          error && "text-danger-text",
          className
        )}
      >
        <Camera className="h-4 w-4" aria-hidden />
      </button>
    </>
  );
}

/** Foto del artículo en el cajón: vista previa y «Agregar/Cambiar/Quitar foto». */
export function FotoArticulo({
  itemId,
  nombre,
  imagenUrl,
  icono,
  apariencia,
  conVista = true,
  onFase,
  deshabilitado,
  extra,
  onCambio,
}: {
  itemId: string;
  nombre: string;
  imagenUrl?: string | null;
  icono?: string | null;
  /** Otra opción en la misma fila de botones (p. ej. «Ícono: …», que solo aplica sin foto). */
  extra?: React.ReactNode;
  /** `false` cuando la vista previa en vivo ya está en otra parte (pestaña «Editar»). */
  conVista?: boolean;
  /** 081 (F3b) — ícono propio, ajuste y fondo (el borrador en edición: la vista previa es en vivo). */
  apariencia?: AparienciaArticulo | null;
  /** Avisa la etapa de la carga (o `null` al terminar): la vista previa en vivo muestra el progreso. */
  onFase?: (fase: FaseFoto | null) => void;
  /** Bloquea los botones (p. ej. mientras se guarda el formulario). */
  deshabilitado?: boolean;
  onCambio: () => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const idEntrada = useId();
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [estado, setEstado] = useState("");

  async function elegida(archivo: File | undefined) {
    if (!archivo) return;
    setOcupado(true);
    setMensaje("");
    setEstado(TEXTO_FASE.reduciendo);
    const r = await reducirYSubir(itemId, archivo, (fase) => { setEstado(TEXTO_FASE[fase]); onFase?.(fase); });
    setOcupado(false);
    onFase?.(null);
    if (r.ok) {
      setEstado("Foto actualizada.");
      onCambio();
    } else {
      setEstado("");
      setMensaje(r.mensaje);
    }
  }

  async function quitar() {
    setOcupado(true);
    setMensaje("");
    setEstado("Quitando foto…");
    onFase?.("subiendo");
    const r = await quitarFotoDeArticulo(itemId);
    setOcupado(false);
    onFase?.(null);
    setConfirmando(false);
    if (r.ok) {
      setEstado("Foto quitada.");
      onCambio();
    } else {
      setEstado("");
      setMensaje(r.mensaje);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {conVista && <MiniaturaArticulo nombre={nombre} imagenUrl={imagenUrl} icono={icono} apariencia={apariencia} tamano="sm" className="h-20 w-20 rounded-lg" />}
      <div className="min-w-0 space-y-1.5">
        <input
          id={idEntrada}
          ref={entrada}
          type="file"
          accept={ACEPTA}
          className="sr-only"
          tabIndex={-1}
          aria-label="Elegir foto del artículo"
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            void elegida(archivo);
          }}
        />
        {confirmando ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-2">¿Quitar la foto?</span>
            <Button size="sm" type="button" variant="destructive" className="min-h-9" disabled={ocupado} onClick={() => void quitar()}>
              Quitar
            </Button>
            <Button size="sm" type="button" variant="ghost" className="min-h-9" disabled={ocupado} onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" type="button" variant="outline" className="min-h-9" disabled={ocupado || deshabilitado} onClick={() => entrada.current?.click()}>
              <ImagePlus className="h-4 w-4" aria-hidden />
              {imagenUrl ? "Cambiar foto" : "Agregar foto"}
            </Button>
            {imagenUrl && (
              <Button size="sm" type="button" variant="ghost" className="min-h-9" disabled={ocupado || deshabilitado} onClick={() => setConfirmando(true)}>
                <Trash2 className="h-4 w-4" aria-hidden />
                Quitar foto
              </Button>
            )}
            {extra}
          </div>
        )}
        <p aria-live="polite" role="status" className={cn("min-h-[16px] text-[11px]", mensaje ? "text-danger-text" : "text-text-3")}>
          {mensaje || estado}
        </p>
      </div>
    </div>
  );
}

/**
 * Elegir la foto ANTES de crear el artículo (alta). Guarda el archivo ya
 * reducido; quien llama lo sube cuando el artículo ya tiene id.
 */
export function ElegirFotoNueva({
  foto,
  onChange,
  disabled,
  nombre,
}: {
  foto: Blob | null;
  onChange: (foto: Blob | null) => void;
  disabled?: boolean;
  nombre: string;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<string | null>(null);

  useEffect(() => {
    if (!foto) {
      setVista(null);
      return;
    }
    const url = URL.createObjectURL(foto);
    setVista(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);

  async function elegida(archivo: File | undefined) {
    if (!archivo) return;
    setProcesando(true);
    setError("");
    try {
      onChange(await reducirImagen(archivo));
    } catch (e) {
      setError(e instanceof ErrorDeImagen ? e.message : "No se pudo preparar la foto.");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <div className="flex items-center gap-3 sm:col-span-2">
      <MiniaturaArticulo nombre={nombre || "Artículo"} imagenUrl={vista} tamano="sm" className="h-16 w-16 rounded-lg" />
      <div className="min-w-0 space-y-1">
        <input
          ref={entrada}
          type="file"
          accept={ACEPTA}
          className="sr-only"
          tabIndex={-1}
          aria-label="Elegir foto del artículo"
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            void elegida(archivo);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" type="button" variant="outline" className="min-h-9" disabled={disabled || procesando} onClick={() => entrada.current?.click()}>
            <ImagePlus className="h-4 w-4" aria-hidden />
            {foto ? "Cambiar foto" : "Agregar foto (opcional)"}
          </Button>
          {foto && (
            <Button size="sm" type="button" variant="ghost" className="min-h-9" disabled={disabled} onClick={() => onChange(null)}>
              <Trash2 className="h-4 w-4" aria-hidden />
              Quitar foto
            </Button>
          )}
        </div>
        <p aria-live="polite" role="status" className={cn("min-h-[16px] text-[11px]", error ? "text-danger-text" : "text-text-3")}>
          {error || (procesando ? "Preparando foto…" : "")}
        </p>
      </div>
    </div>
  );
}
