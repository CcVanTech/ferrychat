"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import { buscarZonas, fraseHora, nombreDeZona, opcionesDeZona } from "@/lib/zonas-horarias";

export function ZonaHorariaClient({ inicial }: { inicial: string }) {
  const router = useRouter();
  const [zona, setZona] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  // La hora y los desfases solo en el navegador: los del servidor podrían no
  // coincidir y romper la hidratación.
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    setAhora(new Date());
    const reloj = setInterval(() => setAhora(new Date()), 5_000);
    return () => clearInterval(reloj);
  }, []);
  // Se recalcula al cambiar la hora en punto o el cuarto: ahí cambia un desfase.
  const cuarto = ahora ? Math.floor(ahora.getTime() / 900_000) : null;
  const opciones = useMemo(
    () => (cuarto === null ? [] : opcionesDeZona(new Date(cuarto * 900_000), inicial)),
    [cuarto, inicial]
  );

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
          <Combobox
            id="zona-horaria"
            valor={zona}
            texto={opciones.find((o) => o.zona === zona)?.etiqueta ?? nombreDeZona(zona)}
            filtrar={(consulta) =>
              buscarZonas(opciones, consulta).map((o) => ({ valor: o.zona, etiqueta: o.etiqueta }))
            }
            onElegir={setZona}
            vacio="Ninguna zona coincide"
          />
          <p className="min-h-4 text-xs text-muted-foreground">{ahora && fraseHora(zona, ahora)}</p>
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
