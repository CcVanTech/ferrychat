import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { consultar } from "@/server/mcp/confirmacion";
import { negocioOAuth } from "@/server/oauth/puerta";
import { DecidirConfirmacion } from "@/components/settings/decidir-confirmacion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Card className="shadow-md" data-testid="confirmacion-mcp-aviso">
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        <CardDescription>{texto}</CardDescription>
      </CardHeader>
    </Card>
  );
}

/**
 * 137 — Aprobar (o no) una acción sensible que pidió una app por el MCP. Misma
 * tarjeta que el consentimiento del OAuth. Solo la ve quien creó la llave o
 * autorizó la app, con su propia sesión; el resultado sale del servidor.
 */
export default async function ConfirmarPage({ params }: Props) {
  const negocio = await negocioOAuth();
  if (!negocio) notFound();
  const { id } = await params;

  const session = await getSessionOrNull();
  const cruda = await leerSesion(await headers()).catch(() => null);
  if (!session || session.organizationId !== negocio.id) {
    if (cruda && (cruda.user as { mustChangePassword?: boolean }).mustChangePassword) redirect("/cambiar-contrasena");
    if (cruda) {
      return <Aviso titulo="Tu cuenta no tiene acceso a este negocio" texto="Entra con la cuenta que conectó la app." />;
    }
    redirect(`/login?next=${encodeURIComponent(`/oauth/confirmar/${encodeURIComponent(id)}`)}`);
  }

  const consulta = await consultar(id, session.organizationId, session.userId);
  if (!consulta) {
    return (
      <Aviso
        titulo="No hay nada que confirmar"
        texto="La solicitud caducó, ya se usó o es de otra cuenta. Si todavía la quieres, pídela de nuevo en el chat."
      />
    );
  }
  if (!consulta.acceso) {
    return <Aviso titulo="Ya no se puede confirmar" texto="La llave o la app que lo pidió, o tus permisos, ya no permiten esta acción. No se cambió nada." />;
  }
  const { solicitud: s, vista } = consulta;
  if (s.estado === "aprobada") {
    return <Aviso titulo="Acción aprobada" texto="Todavía no se ha hecho: vuelve al chat y pide que la repita. Se ejecutará una sola vez." />;
  }
  if (s.estado === "rechazada" || !vista) {
    return <Aviso titulo="Acción rechazada" texto="No se cambió nada." />;
  }
  const { detalle, version } = vista;

  return (
    <Card className="shadow-md" data-testid="confirmacion-mcp">
      <CardHeader>
        <CardTitle>Confirmar: {s.titulo}</CardTitle>
        <CardDescription>
          <span className="font-semibold text-foreground">{s.solicitante}</span> pide hacer esto en{" "}
          <span className="font-semibold text-foreground">{negocio.name}</span> en tu nombre
          {cruda ? ` (${cruda.user.email})` : ""}. Revisa antes de aprobar: no apruebes nada que no hayas pedido.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {s.cambioDesdeLaVista && (
          <p role="alert" className="text-xs text-destructive">
            Lo que se va a cambiar ya no es lo que viste. Revísalo de nuevo.
          </p>
        )}
        <dl className="max-h-80 space-y-2 overflow-y-auto text-sm">
          {detalle.map((d) => (
            <div key={d.etiqueta}>
              <dt className="font-semibold">{d.etiqueta}</dt>
              <dd className="whitespace-pre-wrap break-words text-xs text-text-3">{d.valor}</dd>
            </div>
          ))}
        </dl>
        <DecidirConfirmacion
          id={s.id}
          version={version}
          titulo={s.titulo}
          destructivo={s.herramienta.startsWith("delete_")}
        />
      </CardContent>
    </Card>
  );
}
