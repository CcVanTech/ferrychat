"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { DialogoEquipo } from "@/components/settings/dialogo-equipo";
import { mensajeDeError, pedir, type OpcionesDeAlta } from "@/components/settings/equipo-api";
import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";

/**
 * 123 — Alta de una cuenta. Es modal: mientras la contraseña está a la vista no
 * se puede cambiar de pestaña, y Escape no la descarta.
 */
export function AltaPersona({
  opciones, onCreada, onCerrar,
}: {
  /** Los perfiles que quien crea puede asignar. */
  opciones: OpcionesDeAlta;
  onCreada: () => void;
  onCerrar: () => void;
}) {
  const [perfil, setPerfil] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [created, setCreated] = useState<{ email: string; password: string; nombreAnterior?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function generatePassword() {
    const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    setTempPassword(Array.from(bytes, (b) => alphabet[b % alphabet.length]).join(""));
  }

  async function create() {
    setSaving(true);
    setError(null);
    const [tipo, valor] = perfil.split(/:(.*)/s);
    const res = await pedir("/api/settings/team", "POST", {
      name, email, password: tempPassword,
      perfil: tipo === "sistema" ? { tipo, clave: valor } : { tipo, id: valor },
    });
    setSaving(false);
    if (!res?.ok) {
      setError(res ? await mensajeDeError(res) : "No se pudo crear la cuenta");
      return;
    }
    const { reactivada } = (await res.json()) as { reactivada?: { nombre: string } };
    setCreated({ email, password: tempPassword, nombreAnterior: reactivada?.nombre });
    onCreada();
  }

  return (
    <DialogoEquipo
      titulo={!created ? "Añadir persona" : created.nombreAnterior ? "Cuenta reactivada" : "Cuenta creada"}
      ocupado={saving}
      cerrable={!created && !saving}
      onCerrar={onCerrar}
    >
      {created ? (
        <>
          <div className="rounded-md border border-success-soft bg-success-tint p-3 text-sm">
            <p className="font-medium text-success-text">
              {created.nombreAnterior ? "Cuenta reactivada ✓" : "Cuenta creada ✓"}
            </p>
            {created.nombreAnterior && (
              <p className="mt-1 text-success-text">
                Ya estuvo en el equipo: conserva el nombre «{created.nombreAnterior}» para que el historial no cambie.
              </p>
            )}
            <p className="mt-1 break-all text-success-text">
              Comparte estos datos ahora (no se volverán a mostrar):
              <br />
              <code>{created.email}</code> · contraseña <code>{created.password}</code>
            </p>
            <p className="mt-1 text-success-text">Al entrar por primera vez se le pedirá crear su propia contraseña.</p>
          </div>
          <Button onClick={onCerrar}>Entendido</Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Sin correos ni invitaciones: comparte tú mismo la contraseña temporal (se muestra UNA sola vez). Al
            entrar, la persona creará la suya.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="team-name">Nombre</Label>
            <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="team-email">Correo</Label>
            <Input id="team-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="team-password">Contraseña temporal</Label>
            <div className="flex gap-2">
              <Input
                id="team-password"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="mínimo 8 caracteres"
              />
              <Button variant="outline" onClick={generatePassword}>Generar</Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="team-profile">Perfil</Label>
            <Select id="team-profile" value={perfil} onChange={(e) => setPerfil(e.target.value)}>
              <option value="" disabled>Elige un perfil</option>
              {opciones.sistema.map((clave) => (
                <option key={clave} value={`sistema:${clave}`}>{ETIQUETA_PERFIL_SISTEMA[clave]}</option>
              ))}
              {opciones.personalizados.map((p) => (
                <option key={p.id} value={`personalizado:${p.id}`}>{p.nombre}</option>
              ))}
            </Select>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={saving} onClick={onCerrar}>Cancelar</Button>
            <Button
              disabled={saving || !name.trim() || !email.trim() || tempPassword.length < 8 || !perfil}
              onClick={() => void create()}
            >
              <UserPlus className="h-4 w-4" />
              {saving ? "Creando…" : "Crear"}
            </Button>
          </div>
        </>
      )}
    </DialogoEquipo>
  );
}
