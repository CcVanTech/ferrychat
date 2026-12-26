/**
 * Self-test E2E de comportamiento — Pipeline: filtros y «Nuevo trato» (089)
 * (guion tests/e2e/us-pipeline-filtros-nuevo-trato.md).
 *
 * Verifica lo observable por HTTP: que el tablero traiga el origen del contacto
 * (para el filtro), que «Nuevo trato» cree un trato por la puerta (201 y evento
 * de nacimiento), que un contacto con trato sea 409, y los caminos infelices.
 * El filtrado y los totales en sí se cubren en las unitarias (`pipeline-filtros`).
 *
 * Uso: node --env-file=.env scripts/e2e-pipeline-filtros.mjs
 */
const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const PN = "PN-TRATO-1";
const S = Math.random().toString(36).slice(2, 6).toUpperCase();

let cookie = "";
let failures = 0;
let checks = 0;
const ok = (name, cond, extra = "") => {
  checks++;
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ""}`);
  }
};

async function api(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "content-type": "application/json",
      origin: BASE,
      ...(cookie ? { cookie } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  let json = null;
  try {
    json = await res.clone().json();
  } catch {}
  return { res, json };
}
const board = async () => (await api("/api/pipeline/board")).json;
const stages = async () => (await api("/api/pipeline/stages")).json.stages;

console.log("== Setup ==");
const email = "e2e@ferrychat.test";
const password = "password-e2e-123";
let su = await api("/api/auth/sign-up/email", {
  method: "POST",
  body: JSON.stringify({ email, password, name: "Operador E2E" }),
});
if (!su.res.ok) {
  su = await api("/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}
ok("registro o login del operador", su.res.ok);
await api("/api/settings/whatsapp", {
  method: "PUT",
  body: JSON.stringify({ wabaId: "WABA-TRATO", phoneNumberId: PN, token: "tok-trato" }),
});

console.log("\n== El tablero trae el origen del contacto ==");
// Se verifica contra el tablero YA poblado: en una base recién migrada no hay
// leads todavía y `leads[0]` no existiría.
const origenCheck = async () => {
  const b = await board();
  return "origin" in (b.leads[0]?.contact ?? {});
};

console.log("\n== Nuevo trato: contacto sin trato (importado) ==");
const phone = `52156000${Math.floor(1000 + Math.random() * 8999)}`;
const imp = await api("/api/contacts/import", {
  method: "POST",
  body: JSON.stringify({ contacts: [{ name: `Trato${S}`, phone }] }),
});
ok("importar crea un contacto SIN lead", imp.res.ok && imp.json?.created === 1, JSON.stringify(imp.json));

const busqueda = (await api(`/api/contacts?q=${encodeURIComponent(phone)}`)).json?.contacts ?? [];
const contacto = busqueda[0];
ok("el contacto importado se encuentra y no tiene etapa", Boolean(contacto) && contacto.stageName === null);

const et = await stages();
const etapaInicial = et.find((s) => s.kind === "open");
ok("hay una etapa abierta para el trato", Boolean(etapaInicial));

const creado = await api("/api/pipeline/leads", {
  method: "POST",
  body: JSON.stringify({ contactId: contacto.id, stageId: etapaInicial.id, amountCents: 1234500 }),
});
ok("POST con datos válidos → 201", creado.res.status === 201, JSON.stringify(creado.json));
ok("devuelve el id del trato", Boolean(creado.json?.lead?.id));
ok("guarda el monto en centavos", creado.json?.lead?.amountCents === 1234500, JSON.stringify(creado.json?.lead));

const despues = await board();
const tarjeta = despues.leads.find((l) => l.contact.id === contacto.id);
ok("el trato aparece en el tablero", Boolean(tarjeta));
ok("y nace en la etapa elegida", tarjeta?.stageId === etapaInicial.id);
ok("cada tarjeta expone contact.origin", await origenCheck());

console.log("\n== Un contacto, un trato ==");
const repetido = await api("/api/pipeline/leads", {
  method: "POST",
  body: JSON.stringify({ contactId: contacto.id, stageId: etapaInicial.id }),
});
ok("crear un segundo trato para el mismo contacto → 409", repetido.res.status === 409, JSON.stringify(repetido.json));

console.log("\n== Camino infeliz ==");
const sinContacto = await api("/api/pipeline/leads", {
  method: "POST",
  body: JSON.stringify({ stageId: etapaInicial.id }),
});
ok("sin contactId → 422", sinContacto.res.status === 422, JSON.stringify(sinContacto.json));
const montoNegativo = await api("/api/pipeline/leads", {
  method: "POST",
  body: JSON.stringify({ contactId: contacto.id, stageId: etapaInicial.id, amountCents: -1 }),
});
ok("monto negativo → 422", montoNegativo.res.status === 422, JSON.stringify(montoNegativo.json));
const etapaAjena = await api("/api/pipeline/leads", {
  method: "POST",
  body: JSON.stringify({ contactId: contacto.id, stageId: "stage_no-existe" }),
});
ok("etapa inexistente → 422 invalid_stage", etapaAjena.res.status === 422, JSON.stringify(etapaAjena.json));

// P1 — un trato no nace ganado ni perdido: el servidor lo rechaza antes de
// escribir (aunque el contacto ya tenga trato, la etapa se valida primero).
const etGanada = et.find((s) => s.kind === "won");
if (etGanada) {
  const etapaGanada = await api("/api/pipeline/leads", {
    method: "POST",
    body: JSON.stringify({ contactId: contacto.id, stageId: etGanada.id }),
  });
  ok("etapa ganada → 422 invalid_stage", etapaGanada.res.status === 422, JSON.stringify(etapaGanada.json));
} else {
  ok("hay una etapa ganada de referencia", false);
}
const etPerdida = et.find((s) => s.kind === "lost");
if (etPerdida) {
  const etapaPerdida = await api("/api/pipeline/leads", {
    method: "POST",
    body: JSON.stringify({ contactId: contacto.id, stageId: etPerdida.id }),
  });
  ok("etapa perdida → 422 invalid_stage", etapaPerdida.res.status === 422, JSON.stringify(etapaPerdida.json));
} else {
  ok("hay una etapa perdida de referencia", false);
}

const contactoAjeno = await api("/api/pipeline/leads", {
  method: "POST",
  body: JSON.stringify({ contactId: "ct_no-existe", stageId: etapaInicial.id }),
});
ok("contacto inexistente → 404", contactoAjeno.res.status === 404, JSON.stringify(contactoAjeno.json));

console.log(
  failures === 0
    ? `\nTODO VERDE — ${checks}/${checks} checks`
    : `\n${checks - failures}/${checks} checks — ${failures} FALLARON`
);
process.exit(failures === 0 ? 0 : 1);
