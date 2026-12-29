#!/usr/bin/env node
/**
 * Borra los datos de PRUEBA de una instancia (contactos, conversaciones,
 * mensajes, leads, citas, inventario, pedidos, corridas de Laboratorio y
 * respuestas rápidas), y deja la organización lista para cargar otro cliente.
 *
 * NO borra: la organización, el usuario/dueño, la marca, la credencial de IA,
 * el pipeline ni las etapas. Así no hay que volver a registrarse ni pegar la
 * llave de DeepSeek.
 *
 * Uso:
 *   node scripts/reset-instancia.mjs --dry-run
 *   node scripts/reset-instancia.mjs --yes
 *   node scripts/reset-instancia.mjs --env .env.ferreteria --yes
 *   node scripts/reset-instancia.mjs --yes --keep-kb
 *
 * Después del reset:
 *   - Cliente desde Markdown:
 *       node scripts/cargar-cliente.mjs docs/clientes/<cliente>.md --email ...
 *   - O el demo completo de Ferretería:
 *       pnpm seed
 */
import { readFile } from "node:fs/promises";
import postgres from "postgres";

const TABLAS = [
  // Hijos primero; los FK con CASCADE limpian mensajes, notas, atribuciones
  // y eventos de etapa. Los pedidos van antes que el contacto (FK restrict) y
  // los movimientos antes que el pedido y el artículo (FK restrict).
  // 094 — canjes antes que códigos (las selecciones caen por cascade con la promo).
  "promo_redemption",
  "promo_code",
  "inventory_movement",
  "order_status_event",
  "customer_order_line",
  "customer_order",
  "inventory_import_backup",
  "inventory_item",
  "conversation",
  "booking",
  "contact",
  "lead",
  "agent_test_run",
  "quick_reply",
  "dispatch",
  "offered_slot",
  "conversion_event",
];

function usage() {
  console.log(`
Uso: node scripts/reset-instancia.mjs [opciones]

Opciones:
  --env <archivo>     Lee DATABASE_URL de ese archivo (default .env)
  --org <id>          Organización a limpiar (default: la primera)
  --keep-kb           Conserva el knowledge base actual
  --keep-profile      Conserva el perfil del agente actual
  --dry-run           Solo muestra lo que borraría
  --yes               Confirma el borrado
  -h, --help          Esta ayuda

No borra la organización, el usuario, la marca, la IA ni el pipeline.
`);
}

function parseArgs(argv) {
  const args = {
    env: ".env",
    org: null,
    keepKb: false,
    keepProfile: false,
    dryRun: false,
    yes: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      usage();
      process.exit(0);
    } else if (a === "--env") {
      args.env = argv[++i] ?? ".env";
    } else if (a === "--org") {
      args.org = argv[++i] ?? null;
    } else if (a === "--keep-kb") {
      args.keepKb = true;
    } else if (a === "--keep-profile") {
      args.keepProfile = true;
    } else if (a === "--dry-run") {
      args.dryRun = true;
    } else if (a === "--yes") {
      args.yes = true;
    } else {
      throw new Error(`Opción desconocida: ${a}`);
    }
  }
  return args;
}

async function dsnDe(envFile) {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const text = await readFile(envFile, "utf8");
  const line = text
    .split(/\r?\n/)
    .find((l) => l.startsWith("DATABASE_URL="));
  if (!line) throw new Error(`No hay DATABASE_URL en ${envFile}`);
  return line.slice("DATABASE_URL=".length).trim();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dsn = await dsnDe(args.env);
  const sql = postgres(dsn, { max: 1 });

  try {
    const orgs = args.org
      ? await sql`select id, name from organization where id = ${args.org} limit 1`
      : await sql`select id, name from organization order by created_at limit 1`;
    const org = orgs[0];
    if (!org) throw new Error("No hay organización en esta base");
    const orgId = org.id;

    console.log(`\nOrganización: ${org.name} (${orgId})`);
    console.log(`Base: ${new URL(dsn).pathname.slice(1)}\n`);

    const counts = {};
    for (const tabla of TABLAS) {
      const rows = await sql.unsafe(
        `select count(*)::int as n from "${tabla}" where organization_id = $1`,
        [orgId]
      );
      counts[tabla] = rows[0]?.n ?? 0;
    }
    if (!args.keepKb) {
      const rows = await sql.unsafe(
        `select count(*)::int as n from "kb_entry" where organization_id = $1`,
        [orgId]
      );
      counts.kb_entry = rows[0]?.n ?? 0;
    }

    for (const [tabla, n] of Object.entries(counts)) {
      console.log(`  ${tabla.padEnd(18)} ${n}`);
    }

    if (args.dryRun) {
      console.log("\n--dry-run: no se borró nada.\n");
      return;
    }
    if (!args.yes) {
      throw new Error("Falta --yes para confirmar el borrado");
    }

    await sql.begin(async (tx) => {
      for (const tabla of TABLAS) {
        await tx.unsafe(
          `delete from "${tabla}" where organization_id = $1`,
          [orgId]
        );
      }
      if (!args.keepKb) {
        await tx.unsafe(`delete from "kb_entry" where organization_id = $1`, [
          orgId,
        ]);
      }
      if (!args.keepProfile) {
        await tx.unsafe(
          `update "agent_profile"
             set name = 'Nea', tone = null, instructions = null,
                 escalation_rules = null, greeting = null, tools = null,
                 role = 'calificador', enabled = false, updated_at = now()
           where organization_id = $1`,
          [orgId]
        );
      }
    });

    console.log("\n✓ Datos de prueba borrados.");
    console.log("  Se conservaron: organización, usuario, marca, IA, pipeline y etapas.");
    console.log("\nSiguiente:");
    console.log("  node scripts/cargar-cliente.mjs docs/clientes/<cliente>.md --email ...");
    console.log("  o  pnpm seed   (demo completo de Ferretería)\n");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(`\n✗ ${err.message}\n`);
  process.exit(1);
});
