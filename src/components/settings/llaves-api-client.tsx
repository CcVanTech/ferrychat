"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useZonaNegocio } from "@/components/zona-negocio";
import { formatearFechaYHora } from "@/lib/fechas";
import { SelectorOperaciones } from "@/components/ui/selector-operaciones";
import type { GrupoDeOpciones } from "@/lib/permisos/operaciones";
import { resumenDeAlcances } from "@/lib/permisos/resumen";
import { OAuthApps } from "./oauth-apps";

type Llave = {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  scopes: string[];
  channel: Canal | null;
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
};

type Canal = "api" | "mcp";

const CANALES: { canal: Canal; titulo: string; detalle: string }[] = [
  { canal: "api", titulo: "API REST", detalle: "Integraciones: n8n, tus scripts. No abre el MCP." },
  {
    canal: "mcp",
    titulo: "MCP",
    detalle: "Asistentes de IA (Claude Code, Claude…). Lo sensible pide tu aprobación. No abre la API REST.",
  },
];

/** El MCP no le escribe al cliente. */
const sinEnvios = (grupos: GrupoDeOpciones[]) =>
  grupos.map((g) => ({ ...g, opciones: g.opciones.filter((o) => o.id !== "messages.send") }));

function fecha(iso: string | null, zona: string) {
  if (!iso) return "nunca";
  return formatearFechaYHora(iso, { zona });
}

/**
 * Ajustes → API. Las llaves con las que n8n, un script o un agente con MCP le
 * hablan a este CRM. El valor completo se ve UNA vez, al crearla.
 */
export function ApiKeysClient({ origen }: { origen: string }) {
  const zona = useZonaNegocio();
  const [lista, setLista] = useState<Llave[] | null>(null);
  const [max, setMax] = useState(10);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [grupos, setGrupos] = useState<GrupoDeOpciones[]>([]);
  const [canal, setCanal] = useState<Canal>("api");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [recien, setRecien] = useState<{ nombre: string; secreto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const base = `${origen}/api/v1`;

  const cargar = useCallback(async () => {
    const res = await fetch("/api/settings/api-keys").catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as { keys: Llave[]; max: number; grupos: GrupoDeOpciones[] };
    setGrupos(d.grupos);
    setLista(d.keys);
    setMax(d.max);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function crear() {
    setGuardando(true);
    setError(null);
    const res = await fetch("/api/settings/api-keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: nombre, scopes, channel: canal }),
    }).catch(() => null);
    setGuardando(false);
    const d = (await res?.json().catch(() => null)) as
      | { secret?: string; key?: Llave; error?: { message?: string } }
      | null;
    if (!res?.ok || !d?.secret) {
      setError(d?.error?.message ?? "No se pudo crear la llave. Revisa la conexión.");
      return;
    }
    setRecien({ nombre, secreto: d.secret });
    setCopiado(false);
    setCreando(false);
    setNombre("");
    setScopes([]);
    setCanal("api");
    void cargar();
  }

  async function revocar(l: Llave) {
    if (!window.confirm(`¿Revocar la llave «${l.name}»? Lo que la use dejará de funcionar de inmediato.`)) return;
    const res = await fetch(`/api/settings/api-keys/${l.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) void cargar();
  }

  async function copiar(texto: string) {
    await navigator.clipboard.writeText(texto).catch(() => null);
    setCopiado(true);
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>API</CardTitle>
          <CardDescription>
            Llaves para conectar este CRM con n8n, tus scripts o un agente de IA. Cada llave actúa con
            tus permisos, recortados a lo que marques, y solo ve los datos de este negocio. Cada llave nueva
            sirve para la API o para el MCP. Mándala en la cabecera <span className="font-mono">Authorization: Bearer vk_…</span> a{" "}
            <span className="break-all font-mono">{base}</span>.
          </CardDescription>
          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm">
            <Link href="/settings/api/docs" className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline">
              <BookOpen className="h-4 w-4" /> Ver la documentación
            </Link>
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="font-semibold text-brand-ink hover:underline">
              OpenAPI (JSON)
            </a>
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {recien && (
            <div className="space-y-2 rounded-md border bg-brand-tint p-3" data-testid="llave-nueva">
              <p className="text-sm font-semibold">
                Llave «{recien.nombre}» creada. Cópiala ahora: no se volverá a mostrar.
              </p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-1.5 font-mono text-[12.5px]">
                  {recien.secreto}
                </code>
                <Button size="sm" variant="outline" onClick={() => void copiar(recien.secreto)}>
                  <Copy className="h-4 w-4" /> {copiado ? "Copiada" : "Copiar"}
                </Button>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setRecien(null)}>
                Ya la guardé
              </Button>
            </div>
          )}

          {lista === null ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : lista.length === 0 && !creando ? (
            <p className="text-sm text-text-2">Aún no hay llaves.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {lista.map((l) => (
                <li key={l.id} className="flex items-start gap-3 px-3 py-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-text-3" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {l.name}
                      <Badge variant={l.channel ? "secondary" : "warning"}>
                        {l.channel ? CANALES.find((c) => c.canal === l.channel)!.titulo : "Heredada"}
                      </Badge>
                    </p>
                    <p className="font-mono text-[12.5px] text-text-2">
                      {l.prefix}…{l.last4}
                    </p>
                    <p className="text-xs text-text-3">
                      {resumenDeAlcances(l.scopes)} —
                      último uso: {fecha(l.lastUsedAt, zona)} · {l.requestCount} peticiones
                    </p>
                    {!l.channel && (
                      <p className="text-xs text-warning-text">
                        Abre la API y el MCP: por la API las acciones sensibles no piden confirmación. Para cerrarlo, crea
                        una llave nueva y revoca esta.
                      </p>
                    )}
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Revocar ${l.name}`} onClick={() => void revocar(l)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {!creando && (lista?.length ?? 0) < max && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCreando(true);
                setError(null);
              }}
            >
              <Plus className="h-4 w-4" /> Nueva llave
            </Button>
          )}

          {creando && (
            <div className="space-y-3 rounded-md border bg-subtle p-3" data-testid="form-llave">
              <div className="space-y-1.5">
                <Label htmlFor="ak-nombre">Nombre</Label>
                <Input
                  id="ak-nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="n8n de seguimiento"
                  maxLength={80}
                  autoFocus
                />
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Se usará en</legend>
                {CANALES.map((c) => (
                  <label key={c.canal} className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name="ak-canal"
                      className="mt-1 accent-primary"
                      checked={canal === c.canal}
                      onChange={() => {
                        setCanal(c.canal);
                        if (c.canal === "mcp") setScopes((prev) => prev.filter((s) => s !== "messages.send"));
                      }}
                    />
                    <span>
                      <span className="font-semibold">{c.titulo}</span>
                      <span className="block text-xs text-text-3">{c.detalle}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium">Permisos</legend>
                <SelectorOperaciones
                  grupos={canal === "api" ? grupos : sinEnvios(grupos)}
                  seleccion={scopes}
                  onCambiar={setScopes}
                />
              </fieldset>
              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="sm" disabled={guardando || !nombre.trim() || !scopes.length} onClick={() => void crear()}>
                  {guardando ? "Creando…" : "Crear llave"}
                </Button>
                <Button size="sm" variant="outline" disabled={guardando} onClick={() => setCreando(false)}>
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <OAuthApps origen={origen} />
    </div>
  );
}
