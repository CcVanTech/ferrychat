import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { alcanceDePersona } from "@/server/api-v1/acceso";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";
import { destinoVisible, validarAutorizacion } from "@/server/oauth/autorizar";
import { OPERACIONES_OAUTH } from "@/server/oauth/nucleo";
import { negocioOAuth } from "@/server/oauth/puerta";
import { gruposDeOperaciones } from "@/lib/permisos/operaciones";
import { operacionesOfrecibles } from "@/server/permisos/ofrecibles";
import { SelectorOperaciones } from "@/components/ui/selector-operaciones";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Los parámetros que viajan de la página al POST, tal cual llegaron. */
const CAMPOS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"];

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Card className="shadow-md">
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        <CardDescription>{texto}</CardDescription>
      </CardHeader>
    </Card>
  );
}

/**
 * 069 — Pantalla de consentimiento del OAuth del MCP.
 *
 * Vive en la propia instancia, donde la persona ya inicia sesión: el
 * token que salga de aquí queda atado a ella y a este negocio. Dice qué app
 * pide acceso, a qué negocio, adónde volverá y con qué permisos; configurar
 * el agente solo lo puede conceder un dueño o administrador.
 */
export default async function AutorizarPage({ searchParams }: Props) {
  const negocio = await negocioOAuth();
  if (!negocio) notFound();

  // Todos los valores, también los repetidos: perderlos sería darlos por omitidos.
  const sp = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x])),
  );
  const valor = (n: string) => sp.get(n);
  const v = await validarAutorizacion(negocio, sp);
  if (!v.ok) {
    if ("redirigir" in v) redirect(v.redirigir);
    return <Aviso titulo="No se puede conectar esta app" texto={v.mostrar} />;
  }
  const { peticion } = v;

  const session = await getSessionOrNull();
  if (!session || session.organizationId !== negocio.id) {
    // ¿Hay sesión pero de alguien sin acceso a este negocio? Mandarlo al login
    // sería un ciclo: se le explica.
    const cruda = await leerSesion(await headers()).catch(() => null);
    // 129 — Con contraseña temporal, primero la suya.
    if (cruda && (cruda.user as { mustChangePassword?: boolean }).mustChangePassword) redirect("/cambiar-contrasena");
    if (cruda) {
      return (
        <Aviso
          titulo="Tu cuenta no tiene acceso a este negocio"
          texto={`Entraste como ${cruda.user.email}, que no es parte de «${negocio.name}». Pide que te inviten o entra con otra cuenta.`}
        />
      );
    }
    const aqui = `/oauth/authorize?${new URLSearchParams(
      CAMPOS.flatMap((c) => (valor(c) !== null ? [[c, valor(c)!]] : []))
    ).toString()}`;
    redirect(`/login?next=${encodeURIComponent(aqui)}`);
  }

  const pedidas = await operacionesOfrecibles(
    negocio.id, OPERACIONES_OAUTH.filter((op) => peticion.scopes.includes(op)),
  );
  const delegable = new Set(pedidas.filter((op) => alcanceDePersona(session, op)));
  if (!delegable.size) {
    return <Aviso titulo="No puedes conectar esta app" texto="Tu acceso vigente no permite delegar nada de lo que pide." />;
  }
  const usuario = await leerSesion(await headers())
    .then((s) => s?.user ?? null)
    .catch(() => null);
  const vuelveA = destinoVisible(peticion.redirectUri);

  return (
    <Card className="shadow-md" data-testid="consentimiento-oauth">
      <CardHeader>
        <CardTitle>Conectar «{peticion.client.name}»</CardTitle>
        <CardDescription>
          Esta app pide acceso a <span className="font-semibold text-foreground">{negocio.name}</span> en tu
          nombre{usuario ? ` (${usuario.email})` : ""}. Al aceptar volverás a{" "}
          <span className="break-all font-mono text-foreground">{vuelveA}</span>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" action="/api/oauth/authorize" className="space-y-4">
          {CAMPOS.map((c) => {
            const x = valor(c);
            return x === null ? null : <input key={c} type="hidden" name={c} value={x} />;
          })}
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">Marca lo que podrá hacer:</legend>
            <SelectorOperaciones nombre="permiso" grupos={gruposDeOperaciones(pedidas, (op) => delegable.has(op))} />
          </fieldset>
          <p className="text-xs text-text-3">
            La app actuará con tus permisos y solo sobre este negocio. Si no marcas nada no se conecta. Puedes
            desconectarla cuando quieras en Ajustes →{" "}
            {permite(session, "integraciones.configurar", canConfigure(session.role)) ? "API y MCP" : "Apps conectadas"}.
          </p>
          <div className="flex gap-2">
            <Button type="submit" name="decision" value="permitir" className="flex-1">
              Permitir
            </Button>
            <Button type="submit" name="decision" value="cancelar" variant="outline">
              Cancelar
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
