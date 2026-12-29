"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ORIGENES_CONSENTIMIENTO, type EstadoConsentimiento, type EstadoEventoConsentimiento, type HistorialConsentimiento, type OrigenConsentimiento,
} from "@/lib/consentimiento";
import { formatearFechaYHora } from "@/lib/fechas";
import { useZonaNegocio } from "@/components/zona-negocio";

const ORIGEN: Record<OrigenConsentimiento, string> = {
  whatsapp: "WhatsApp",
  otro_canal_escrito: "Otro canal escrito",
  llamada: "Llamada",
  presencial: "En persona",
  formulario: "Formulario",
};

const ESTADO = {
  sin_registro: { texto: "Sin registro", detalle: "No hay aceptación registrada. No se incluye en promociones.", variante: "secondary" },
  otorgado: { texto: "Consentimiento otorgado", detalle: "El contacto aceptó recibir promociones.", variante: "success" },
  baja: { texto: "Baja", detalle: "El contacto no se incluye en promociones.", variante: "warning" },
} as const;

const ACCION = { otorgado: "Registrar consentimiento", retirado: "Registrar baja" } as const;

/**
 * Acciones que se ofrecen según el estado actual. En «baja» no se repite
 * «Registrar baja»: ya está en baja y volver a pedirla solo confunde.
 */
export function accionesDeConsentimiento(estado: EstadoConsentimiento | null): EstadoEventoConsentimiento[] {
  if (!estado) return [];
  return estado === "baja" ? ["otorgado"] : ["otorgado", "retirado"];
}

export function ConsentimientoContacto({ contactoId, puedeEditar }: { contactoId: string; puedeEditar: boolean }) {
  const titulo = useId();
  const zona = useZonaNegocio();
  const [lectura, setLectura] = useState<HistorialConsentimiento | "error" | null>(null);
  const [accion, setAccion] = useState<EstadoEventoConsentimiento | null>(null);
  const [aviso, setAviso] = useState("");
  const ruta = `/api/contacts/${encodeURIComponent(contactoId)}/consentimiento`;
  const solicitud = useRef<AbortController | null>(null);

  const cargar = useCallback(async () => {
    solicitud.current?.abort();
    const controlador = new AbortController();
    solicitud.current = controlador;
    const res = await fetch(ruta, { cache: "no-store", signal: controlador.signal }).catch(() => null);
    const datos = res?.ok ? await res.json().catch(() => null) as HistorialConsentimiento | null : null;
    if (!controlador.signal.aborted) setLectura(datos ?? "error");
  }, [ruta]);

  useEffect(() => {
    void cargar();
    return () => solicitud.current?.abort();
  }, [cargar]);

  const estado = lectura && lectura !== "error" ? ESTADO[lectura.estado] : null;
  return (
    <section aria-labelledby={titulo} className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titulo} className="text-sm font-semibold">Promociones</h3>
        {estado && <Badge variant={estado.variante}>{estado.texto}</Badge>}
      </div>
      <p role="status" className="sr-only">{aviso}</p>
      {lectura === null && <p role="status" className="text-sm text-muted-foreground">Cargando consentimiento…</p>}
      {lectura === "error" && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">No se pudo consultar el consentimiento.</p>
          <Button variant="outline" className="min-h-11" onClick={() => void cargar()}>Reintentar</Button>
        </div>
      )}
      {lectura && lectura !== "error" && (
        <>
          <p className="text-sm text-muted-foreground">{estado?.detalle}</p>
          {puedeEditar && (
            <div className="flex flex-wrap gap-2">
              {accionesDeConsentimiento(lectura.estado).map((opcion) => (
                <Button key={opcion} type="button" variant="outline" size="sm" className="min-h-11"
                  onClick={() => { setAviso(""); setAccion(opcion); }}>{ACCION[opcion]}</Button>
              ))}
            </div>
          )}
          {lectura.eventos.length > 0 && (
            <details className="border-t">
              <summary className="min-h-11 cursor-pointer rounded py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Historial ({lectura.eventos.length})
              </summary>
              <ol className="space-y-3 pt-1">
                {lectura.eventos.map((evento) => (
                  <li key={evento.id} className="space-y-1 border-l-2 pl-3 text-sm">
                    <p className="font-medium">{evento.estado === "otorgado" ? "Consentimiento otorgado" : "Baja"} · {ORIGEN[evento.origen]}</p>
                    <p className="text-muted-foreground">
                      Ocurrió: <time dateTime={evento.ocurridoEn}>{formatearFechaYHora(evento.ocurridoEn, { zona })}</time>
                    </p>
                    <p className="break-words text-xs text-muted-foreground">
                      Registró: {evento.autor ?? "Usuario no disponible"} · <time dateTime={evento.registradoEn}>{formatearFechaYHora(evento.registradoEn, { zona })}</time>
                    </p>
                    {evento.nota && <p className="whitespace-pre-wrap break-words">{evento.nota}</p>}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
      {accion && (
        <FormularioConsentimiento estado={accion} ruta={ruta} onCerrar={() => setAccion(null)}
          onGuardado={() => {
            setAccion(null);
            setAviso(accion === "retirado" ? "Baja registrada." : "Consentimiento registrado.");
            void cargar();
          }} />
      )}
    </section>
  );
}

function FormularioConsentimiento({ estado, ruta, onCerrar, onGuardado }: {
  estado: EstadoEventoConsentimiento; ruta: string; onCerrar: () => void; onGuardado: () => void;
}) {
  const id = useId();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const enCurso = useRef(false);
  const intento = useRef<{ datos: string; clave: string } | null>(null);
  const [ahora] = useState(() => {
    const fecha = new Date();
    return new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enCurso.current) return;
    const datos = new FormData(e.currentTarget);
    const fecha = new Date(String(datos.get("fecha")));
    if (!Number.isFinite(fecha.getTime()) || fecha.getTime() > Date.now()) {
      setError("Indica la fecha y hora en que ocurrió. No puede ser futura.");
      return;
    }
    const cuerpo = { estado, ocurridoEn: fecha.toISOString(), origen: datos.get("origen"), nota: datos.get("nota") };
    const serializado = JSON.stringify(cuerpo);
    if (intento.current?.datos !== serializado) {
      intento.current = { datos: serializado, clave: crypto.randomUUID() };
    }
    enCurso.current = true;
    setOcupado(true);
    setError("");
    const res = await fetch(ruta, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...cuerpo, clave: intento.current.clave }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    enCurso.current = false;
    setOcupado(false);
    if (res?.ok) { onGuardado(); return; }
    setError(res?.status === 403 ? "Ya no tienes permiso para registrar este cambio." :
      res?.status === 404 ? "El contacto ya no está disponible." :
      res?.status === 422 ? "Revisa la fecha, el origen y la longitud de la nota." :
      "No pudimos confirmar el registro. Reintenta sin cambiar los datos para evitar duplicarlo.");
  }

  return (
    <DialogoModal etiquetadoPor={`${id}-titulo`} onCerrar={() => { if (!enCurso.current) onCerrar(); }}
      cerrarConFondo={false} className="max-w-md p-5">
      <h4 id={`${id}-titulo`} className="text-lg font-semibold">{ACCION[estado]}</h4>
      <p className="mt-1 text-sm text-muted-foreground">
        {estado === "otorgado"
          ? "Regístralo solo si el contacto aceptó explícitamente recibir promociones."
          : "Registra cuándo pidió dejar de recibir promociones."}
      </p>
      <form className="mt-4 space-y-4" onSubmit={guardar}>
        <fieldset disabled={ocupado} className="min-w-0 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-origen`}>Origen</Label>
            <select id={`${id}-origen`} name="origen" required defaultValue=""
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <option value="">Selecciona cómo lo comunicó</option>
              {ORIGENES_CONSENTIMIENTO.map((origen) => <option key={origen} value={origen}>{ORIGEN[origen]}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-fecha`}>Fecha y hora del hecho</Label>
            <Input id={`${id}-fecha`} name="fecha" type="datetime-local" required defaultValue={ahora}
              aria-describedby={`${id}-hora`} className="min-h-11 min-w-0" />
            <p id={`${id}-hora`} className="text-xs text-muted-foreground">Usa la hora local de este dispositivo.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-nota`}>Nota (opcional)</Label>
            <Textarea id={`${id}-nota`} name="nota" maxLength={240} rows={2} placeholder="Sin documentos ni datos sensibles" />
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={ocupado} onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" className="min-h-11" disabled={ocupado}>{ocupado ? "Guardando…" : ACCION[estado]}</Button>
        </div>
      </form>
    </DialogoModal>
  );
}
