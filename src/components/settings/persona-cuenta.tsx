"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { DialogoEquipo } from "@/components/settings/dialogo-equipo";
import { mensajeDeError, pedir, type MiembroPermisos } from "@/components/settings/equipo-api";
import { plural } from "@/lib/equipo-vista";

/**
 * 129 — Cuenta de otra persona: restablecer su contraseña o quitarla del equipo.
 * El servidor vuelve a exigir Propietario; aquí solo se ofrece.
 */
export function useCuentaDePersona({
  miembro, otros, onCambio, onQuitada,
}: {
  miembro: MiembroPermisos;
  /** El resto del equipo: a quién se le pueden pasar los cobros. */
  otros: MiembroPermisos[];
  onCambio: () => Promise<void>;
  onQuitada: (nombre: string) => void;
}) {
  const [dialogo, setDialogo] = useState<"restablecer" | "quitar" | null>(null);
  const [temporal, setTemporal] = useState<string | null>(null);
  const [cobros, setCobros] = useState(0);
  const [nuevo, setNuevo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/settings/team/${miembro.id}`;

  function cerrar() {
    setDialogo(null);
    setError(null);
    setNuevo("");
  }

  async function abrirQuitar() {
    setOcupado(true);
    setError(null);
    const res = await pedir(url, "GET");
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    setCobros(((await res.json()) as { cobrosPendientes: number }).cobrosPendientes);
    setDialogo("quitar");
  }

  async function restablecer() {
    setOcupado(true);
    setError(null);
    const res = await pedir(`${url}/contrasena`, "POST");
    setOcupado(false);
    if (!res?.ok) {
      setError(await mensajeDeError(res));
      return;
    }
    setTemporal(((await res.json()) as { contrasena: string }).contrasena);
    setDialogo(null);
  }

  async function quitar() {
    if (cobros > 0 && !nuevo) {
      setError("Elige a quién pasan los cobros pendientes");
      return;
    }
    setOcupado(true);
    setError(null);
    const res = await pedir(url, "DELETE", { cobrosVistos: cobros, nuevoResponsableId: nuevo || null });
    setOcupado(false);
    if (res?.ok) {
      onQuitada(miembro.nombre);
      await onCambio();
      return;
    }
    const data = (await res?.clone().json().catch(() => null)) as
      { error?: { details?: { cobrosPendientes?: number } } } | null | undefined;
    // Apareció (o se saldó) un cobro entre abrir y confirmar.
    const ahora = data?.error?.details?.cobrosPendientes;
    if (ahora !== undefined) setCobros(ahora);
    setError(await mensajeDeError(res));
  }

  const alerta = error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>;

  const acciones = (
    <section aria-label="Cuenta" className="space-y-2 border-t pt-4">
      <h4 className="text-base font-bold tracking-tight">Cuenta</h4>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={ocupado} onClick={() => setDialogo("restablecer")}>
          Restablecer contraseña
        </Button>
        <Button variant="destructive" disabled={ocupado} onClick={() => void abrirQuitar()}>
          Quitar del equipo
        </Button>
      </div>
      {!dialogo && alerta}
    </section>
  );

  const dialogos = (
    <>
      {dialogo === "restablecer" && (
        <ConfirmDialog
          capa="z-[90]"
          titulo="Restablecer contraseña"
          etiquetaConfirmar="Restablecer"
          etiquetaOcupado="Restableciendo…"
          ocupado={ocupado}
          onCancelar={cerrar}
          onConfirmar={() => void restablecer()}
        >
          <p>
            {miembro.nombre} saldrá de todas sus sesiones y tendrá que crear una contraseña propia al entrar con
            la temporal.
          </p>
          {alerta}
        </ConfirmDialog>
      )}
      {dialogo === "quitar" && (
        <ConfirmDialog
          capa="z-[90]"
          titulo={`Quitar del equipo a ${miembro.nombre}`}
          etiquetaConfirmar="Quitar del equipo"
          etiquetaOcupado="Quitando…"
          destructivo
          ocupado={ocupado}
          onCancelar={cerrar}
          onConfirmar={() => void quitar()}
        >
          <p>Perderá el acceso ahora mismo. Sus ventas y mensajes se conservan con su nombre.</p>
          {cobros > 0 && (
            <div className="mt-3 space-y-1.5">
              <p>Tiene {plural(cobros, "cobro pendiente", "cobros pendientes")} a su cargo.</p>
              <Label htmlFor="nuevo-responsable">¿Quién se hace cargo?</Label>
              <Select id="nuevo-responsable" value={nuevo} onChange={(e) => { setNuevo(e.target.value); setError(null); }}>
                <option value="" disabled>Elige una persona</option>
                {otros.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
              </Select>
            </div>
          )}
          {alerta}
        </ConfirmDialog>
      )}
      {temporal && (
        <DialogoEquipo titulo="Contraseña restablecida" cerrable={false} onCerrar={() => setTemporal(null)}>
          <div className="rounded-md border border-success-soft bg-success-tint p-3 text-sm">
            <p className="break-all text-success-text">
              Comparte estos datos ahora (no se volverán a mostrar):
              <br />
              <code>{miembro.correo}</code> · contraseña <code data-testid="contrasena-temporal">{temporal}</code>
            </p>
          </div>
          <Button onClick={() => setTemporal(null)}>Entendido</Button>
        </DialogoEquipo>
      )}
    </>
  );

  return { acciones, dialogos };
}
