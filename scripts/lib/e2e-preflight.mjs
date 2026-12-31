/**
 * 137 — Antes de que un arnés escriba: la app es local, SUS destinos efectivos
 * de Meta e IA son los mocks del runner (lo dice ella: `/api/dev/destinos`) y
 * usa la MISMA base aislada que el guion. Falla cerrado, las sondas tienen tope
 * de tiempo y no siguen redirecciones, y no muestra URLs, credenciales ni datos.
 *
 * Solo pasa con las bases que crea `run-e2e --aislado`. La única escritura es
 * una marca en esa base (ya comprobado que lo es), que se deshace al terminar.
 */
import { randomBytes } from "node:crypto";
import { PREFIJO_BASE_AISLADA } from "./e2e-run.mjs";

export class PreflightFallido extends Error {}

/** Tope por sonda: la primera petición de `next dev` compila la ruta. */
export const TOPE_SONDA_MS = 60_000;

const LOCALES = ["localhost", "127.0.0.1", "[::1]"];
const si = (v) => ["on", "1", "true", "si", "sí", "yes"].includes((v ?? "").trim().toLowerCase());
const urlDe = (v) => {
  try {
    return new URL(v);
  } catch {
    return null;
  }
};
const exigir = (cond, motivo) => {
  if (!cond) throw new PreflightFallido(motivo);
};

/** Sin tocar red ni base. */
function revisarEntorno(env, base) {
  const app = urlDe(base);
  const bd = urlDe(env.DATABASE_URL);
  exigir(app && LOCALES.includes(app.hostname), "la app tiene que ser local");
  exigir(
    bd && LOCALES.includes(bd.hostname) && bd.pathname.slice(1).startsWith(PREFIJO_BASE_AISLADA),
    "la base no es una de `--aislado`: corre el guion con `pnpm e2e <nombre> --aislado`",
  );
  for (const v of ["META_GRAPH_BASE_URL", "OPENROUTER_BASE_URL"]) {
    exigir((env[v] ?? "").startsWith(`${base}/api/dev/`), `${v} no apunta a los mocks de esta app`);
  }
  for (const v of ["WA_MOCK_ENABLED", "API_V1", "PEDIDOS", "AGENDA"]) exigir(si(env[v]), `${v} tiene que estar encendido`);
  exigir(!env.AGENTE_IA || si(env.AGENTE_IA), "AGENTE_IA tiene que estar encendido o sin definir");
}

/**
 * @param {{ env: Record<string, string | undefined>, base: string, email: string,
 *   sql: (partes: TemplateStringsArray, ...valores: any[]) => PromiseLike<any>,
 *   pedir?: (url: string, init?: RequestInit) => Promise<Response>, topeMs?: number }} opciones
 */
export async function preflightAislado({ env, base, email, sql, pedir = fetch, topeMs = TOPE_SONDA_MS }) {
  revisarEntorno(env, base);
  // Una redirección cuenta como fallo: podría llevar la sonda a otra instancia.
  const sondear = (ruta) => pedir(`${base}${ruta}`, { redirect: "manual", signal: AbortSignal.timeout(topeMs) });
  try {
    const respuesta = await sondear(`/api/dev/destinos?base=${encodeURIComponent(base)}`);
    exigir(respuesta.status === 200, "la app no acredita sus destinos (mocks apagados, producción o versión sin la sonda)");
    const destinos = await respuesta.json();
    for (const [clave, nombre] of [["meta", "Meta"], ["instagram", "Instagram"], ["ia", "IA"]]) {
      exigir(destinos?.[clave] === true, `el destino de ${nombre} de la app no es el mock de esta corrida`);
    }

    const orgs = await sql`
      select o.id, o.metadata, exists (
        select 1 from member m join "user" u on u.id = m.user_id where m.organization_id = o.id and u.email = ${email}
      ) as propia from organization o`;
    exigir(orgs.length === 1 && orgs[0].propia, "la base no tiene exactamente el negocio de la cuenta E2E");

    // ¿La app lee ESTA base? Se marca el nombre del negocio y se mira en el login público.
    const [{ id, metadata }] = orgs;
    const marca = `qa-${randomBytes(5).toString("hex")}`;
    const previa = JSON.parse(metadata ?? "{}");
    await sql`update organization set metadata = ${JSON.stringify({ ...previa, branding: { ...previa.branding, name: marca } })} where id = ${id}`;
    try {
      const login = await sondear("/login");
      exigir(login.status === 200 && (await login.text()).includes(marca), "la app no usa la misma base que el guion");
    } finally {
      await sql`update organization set metadata = ${metadata} where id = ${id}`;
    }
  } catch (err) {
    if (err instanceof PreflightFallido) throw err;
    // El error original puede traer la URL de la base o datos: no se muestra.
    throw new PreflightFallido("no se pudo verificar la app o la base");
  }
}
