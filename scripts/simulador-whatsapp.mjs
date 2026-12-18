/**
 * Simulador de WhatsApp para probar en esta PC con el build de producción.
 * Hace de Graph API en :3301: acepta lo que envía la app y, a los 3 segundos,
 * contesta como si fuera el cliente por el webhook. Nada sale a Meta.
 * Los mocks internos del repo solo existen en desarrollo; esto no los toca.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const APP = "http://127.0.0.1:3300";
const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")])
);
const WABA = "200000000000001";
let n = Date.now();

function entregar(phoneNumberId, value) {
  return fetch(`${APP}/api/webhooks/wa/${env.META_WEBHOOK_VERIFY_TOKEN}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: WABA, changes: [{ field: "messages", value: {
        messaging_product: "whatsapp", metadata: { phone_number_id: phoneNumberId }, ...value,
      } }] }],
    }),
  }).catch(() => {});
}

createServer((req, res) => {
  const trozos = [];
  req.on("data", (c) => trozos.push(c));
  req.on("end", () => {
    const path = req.url.split("?")[0].split("/").filter(Boolean).filter((p) => !/^v\d/.test(p));
    let body = {};
    try { body = JSON.parse(Buffer.concat(trozos).toString("utf8")); } catch { /* multipart */ }
    const responder = (json) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(json));
    };
    if (req.method === "POST" && path[1] === "media") return responder({ id: `media_${++n}` });
    if (req.method === "POST" && path[1] === "messages") {
      if (!body.to || body.status === "read") return responder({ success: true });
      const id = `wamid.sim.${++n}`;
      const seg = () => String(Math.floor(Date.now() / 1000));
      if (body.type !== "reaction") {
        setTimeout(async () => {
          await entregar(path[0], { statuses: [{ id, status: "delivered", timestamp: seg(), recipient_id: body.to }] });
          await entregar(path[0], {
            contacts: [{ wa_id: body.to, profile: { name: body.to } }],
            messages: [{ from: body.to, id: `wamid.sim.in.${++n}`, timestamp: seg(), type: "text",
              text: { body: "[PRUEBA] Respuesta simulada del cliente. ¿Me confirma el precio y la entrega?" } }],
          });
        }, 3000);
      }
      return responder({ messaging_product: "whatsapp", contacts: [{ input: body.to, wa_id: body.to }], messages: [{ id }] });
    }
    return responder(req.method === "GET" ? { data: [] } : { success: true });
  });
}).listen(3301, "127.0.0.1", () => console.log("Simulador de WhatsApp en http://127.0.0.1:3301"));
