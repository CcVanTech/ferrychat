/**
 * 2.2 (C04/P4) — Habilitación comercial LOCAL del módulo de agente de IA.
 *
 * La enciende y apaga SOLO el operador de la instancia, desde su servidor:
 * no hay servidor central, licencias ni dependencia de red. La activación del
 * negocio es un paso posterior y la hace el responsable del negocio en
 * Ajustes; este CLI nunca activa ni enciende respuestas automáticas.
 *
 *   pnpm run-ts scripts/agente-ia.ts estado [--org <id>] [--json]
 *   pnpm run-ts scripts/agente-ia.ts habilitar [--org <id>] [--json]
 *   pnpm run-ts scripts/agente-ia.ts revocar [--org <id>] [--json]
 *
 * En la imagen Docker va empaquetado: `node agente-ia.mjs <comando>` en la
 * terminal del contenedor, con su DATABASE_URL y AGENTE_IA.
 *
 * Sin `--org`, si la instancia tiene una sola organización, se usa esa.
 * `revocar` además corta los despachos pendientes de esa organización y marca
 * los entregados como revisados; nunca borra mensajes.
 */
import postgres from "postgres";
import {
  evaluarModuloAgente,
  parseNivelAgenteIa,
  type PoliticaModuloAgente,
} from "@/server/agent/estado";

const args = process.argv.slice(2);
const comando = args[0];
const flags = new Set(args.slice(1));

if (!comando || comando === "-h" || comando === "--help") {
  console.log(`Uso, en la terminal del contenedor: node agente-ia.mjs <estado|habilitar|revocar> [--org <id>] [--json]
Uso, desde el repositorio:          pnpm run-ts scripts/agente-ia.ts <estado|habilitar|revocar> [--org <id>] [--json]

  estado     Muestra el estado del módulo (nivel de despliegue, habilitación
             comercial local y activación del negocio) por organización.
  habilitar  Habilita comercialmente el módulo para la organización. No lo
             activa: eso lo hace el responsable en Ajustes.
  revocar    Retira la habilitación comercial, desactiva y corta despachos
             pendientes de esa organización (sin borrar mensajes).

Opciones: --org <id>, --json, -h/--help.`);
  process.exit(0);
}
if (!["estado", "habilitar", "revocar"].includes(comando)) {
  console.error(`Comando desconocido: ${comando}. Usa --help.`);
  process.exit(2);
}

let orgId: string | null = null;
for (let i = 1; i < args.length; i++) {
  if (args[i] === "--org") {
    orgId = args[++i] ?? null;
    if (!orgId) {
      console.error("Falta el id después de --org.");
      process.exit(2);
    }
  } else if (args[i] === "--json" || args[i] === "-h" || args[i] === "--help") {
    // ya tratados
  } else {
    console.error(`Opción desconocida: ${args[i]}. Usa --help.`);
    process.exit(2);
  }
}

const dsn = process.env.DATABASE_URL;
if (!dsn) {
  console.error("Falta DATABASE_URL en el entorno (o en .env).");
  process.exit(1);
}

const sql = postgres(dsn, { max: 1 });

type Org = { id: string; name: string };
type Modulo = { commercial_enabled: boolean; activated: boolean };

function politicaDe(org: Org, mod: Modulo | undefined, perfilActivo: boolean): PoliticaModuloAgente {
  return evaluarModuloAgente({
    nivel: parseNivelAgenteIa(process.env.AGENTE_IA),
    modulo: mod
      ? { commercialEnabled: mod.commercial_enabled, activated: mod.activated }
      : null,
    perfilActivo,
  });
}

async function elegirOrg(): Promise<Org | null> {
  if (orgId) {
    const rows = await sql<Org[]>`select id, name from organization where id = ${orgId} limit 1`;
    if (!rows[0]) {
      console.error(`No existe la organización ${orgId}.`);
      return null;
    }
    return rows[0];
  }
  const rows = await sql<Org[]>`select id, name from organization order by created_at`;
  if (rows.length === 1) return rows[0]!;
  if (rows.length === 0) {
    console.error("No hay organizaciones en esta base.");
    return null;
  }
  if (comando === "estado") return null; // lista todas abajo
  console.error("Hay varias organizaciones: indica --org <id>.");
  for (const o of rows) console.error(`  ${o.id}  ${o.name}`);
  return null;
}

async function estadoDe(org: Org) {
  const [mod] = await sql<Modulo[]>`
    select commercial_enabled, activated from agent_module where organization_id = ${org.id} limit 1
  `;
  const [perfil] = await sql<{ enabled: boolean }[]>`
    select enabled from agent_profile where organization_id = ${org.id} limit 1
  `;
  const p = politicaDe(org, mod, perfil?.enabled === true);
  return {
    organizationId: org.id,
    organizationName: org.name,
    estado: p.estado,
    motivo: p.motivo,
    nivelDespliegue: p.nivel,
    habilitacionComercial: p.comercialHabilitado,
    activado: p.activado,
    perfilActivo: p.perfilActivo,
  };
}

try {
  if (comando === "estado") {
    const una = await elegirOrg();
    const orgs = una
      ? [una]
      : await sql<Org[]>`select id, name from organization order by created_at`;
    const filas = [];
    for (const o of orgs) filas.push(await estadoDe(o));
    if (flags.has("--json")) {
      console.log(JSON.stringify(filas, null, 2));
    } else if (filas.length === 0) {
      console.log("No hay organizaciones en esta base.");
    } else {
      for (const f of filas) {
        console.log(
          `${f.organizationId} (${f.organizationName}): ${f.estado} · ${f.motivo} · AGENTE_IA=${f.nivelDespliegue} · comercial=${f.habilitacionComercial} · activado=${f.activado} · respuestas=${f.perfilActivo ? "encendidas" : "apagadas"}`
        );
      }
    }
  } else {
    const org = await elegirOrg();
    if (!org) process.exitCode = 1;
    else if (comando === "habilitar") {
      const ahora = new Date();
      await sql`
        insert into agent_module (organization_id, commercial_enabled, commercial_enabled_at, activated, created_at, updated_at)
        values (${org.id}, true, ${ahora}, false, ${ahora}, ${ahora})
        on conflict (organization_id) do update
          set commercial_enabled = true,
              commercial_enabled_at = coalesce(agent_module.commercial_enabled_at, ${ahora}),
              updated_at = ${ahora}
      `;
      const estado = await estadoDe(org);
      if (flags.has("--json")) console.log(JSON.stringify(estado, null, 2));
      else
        console.log(
          `${estado.organizationId}: habilitación comercial puesta (${estado.estado}). ` +
            "El responsable del negocio debe activarlo en Ajustes → Agente."
        );
    } else {
      const ahora = new Date();
      await sql.begin(async (tx) => {
        await tx`
          update agent_module
             set commercial_enabled = false,
                 activated = false,
                 activated_at = null,
                 activated_by_user_id = null,
                 updated_at = ${ahora}
           where organization_id = ${org.id}
        `;
        await tx`
          update dispatch
             set status = 'descartado',
                 leased_until = null,
                 last_error = 'habilitación comercial retirada',
                 updated_at = ${ahora}
           where organization_id = ${org.id}
             and status in ('pendiente', 'en_vuelo')
        `;
        await tx`
          update dispatch
             set safety_net_at = ${ahora}
           where organization_id = ${org.id}
             and status = 'entregado'
             and safety_net_at is null
        `;
      });
      const estado = await estadoDe(org);
      if (flags.has("--json")) console.log(JSON.stringify(estado, null, 2));
      else
        console.log(
          `${estado.organizationId}: habilitación comercial retirada y módulo desactivado (${estado.estado}). Despachos pendientes cortados; mensajes conservados.`
        );
    }
  }
} catch (err) {
  console.error("No se pudo completar:", err instanceof Error ? err.message : "error desconocido");
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 1 }).catch(() => {});
}
