"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/**
 * 2.2 — Activación del módulo de agente de IA por el responsable del negocio.
 * Solo aparece cuando el operador ya habilitó el módulo comercialmente para
 * esta organización. Activar el módulo no enciende respuestas automáticas:
 * eso sigue en Agente, aparte.
 */
export function ActivarAgenteClient() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function activar() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/settings/agent/activar", { method: "POST" }).catch(
      () => null
    );
    setBusy(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo activar el módulo de agente de IA.");
      return;
    }
    router.refresh();
    router.push("/agent");
  }

  return (
    <div className="max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand" strokeWidth={1.8} aria-hidden />
            Activar el agente de IA
          </CardTitle>
          <CardDescription>
            La habilitación comercial de este negocio ya está puesta. Actívala
            aquí para configurar el agente, su conocimiento y su proveedor de
            IA. Las respuestas automáticas siguen apagadas hasta que las
            enciendas en la pantalla Agente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-text-2">
            <li>Configurar el perfil y el conocimiento del negocio.</li>
            <li>Crear el Laboratorio y ejecutar pruebas sin WhatsApp.</li>
            <li>Elegir el proveedor y la llave de IA.</li>
          </ul>
          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <Button disabled={busy} onClick={() => void activar()}>
            {busy ? "Activando…" : "Activar agente de IA"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
