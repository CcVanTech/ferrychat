"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

/** Los nombres IANA no dicen el país: las zonas habituales, con nombre en español. */
const HABITUALES = [
  ["America/Guayaquil", "Ecuador (Quito, Guayaquil)"],
  ["Pacific/Galapagos", "Ecuador (Galápagos)"],
  ["America/Bogota", "Colombia"],
  ["America/Lima", "Perú"],
  ["America/Guayaquil", "Ecuador (Guayaquil)"],
  ["America/Mexico_City", "México (centro)"],
  ["America/Santiago", "Chile"],
  ["America/Argentina/Buenos_Aires", "Argentina"],
  ["America/New_York", "Estados Unidos (este)"],
  ["Europe/Madrid", "España (península)"],
] as const;

export function ZonaHorariaClient({ inicial }: { inicial: string }) {
  const router = useRouter();
  const [zona, setZona] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const zonas = Intl.supportedValuesOf("timeZone");

  async function guardar() {
    setGuardando(true);
    setAviso(null);
    const res = await fetch("/api/settings/timezone", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ timezone: zona }),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      setAviso({ ok: false, texto: "No se pudo guardar la zona horaria." });
      return;
    }
    setAviso({ ok: true, texto: "Zona horaria guardada." });
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Zona horaria</CardTitle>
        <CardDescription>
          Con ella se cuentan los días y se muestran las horas de pedidos, envíos,
          resultados y actividad.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="zona-horaria">Zona del negocio</Label>
          <Select id="zona-horaria" value={zona} onChange={(e) => setZona(e.target.value)} className="w-full">
            <optgroup label="Habituales">
              {HABITUALES.map(([z, nombre]) => (
                <option key={z} value={z}>
                  {nombre}
                </option>
              ))}
            </optgroup>
            <optgroup label="Todas">
              {!zonas.includes(zona) && !HABITUALES.some(([z]) => z === zona) && <option value={zona}>{zona}</option>}
              {zonas
                .filter((z) => !HABITUALES.some(([h]) => h === z))
                .map((z) => (
                  <option key={z} value={z}>
                    {z.replace(/_/g, " ")}
                  </option>
                ))}
            </optgroup>
          </Select>
        </div>
        {aviso && (
          <p role="status" className={aviso.ok ? "text-sm text-success" : "text-sm text-destructive"}>
            {aviso.texto}
          </p>
        )}
        <Button onClick={() => void guardar()} disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar"}
        </Button>
      </CardContent>
    </Card>
  );
}
