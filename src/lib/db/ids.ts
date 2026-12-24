import { customAlphabet } from "nanoid";

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
const nano = customAlphabet(alphabet, 20);

/**
 * 080 — El ID de pedido se dicta por teléfono y se teclea a mano: base32
 * Crockford (sin I, L, O, U) y 8 caracteres, `ord_` + 8 = 12 en total.
 * No se reutiliza para el resto de IDs, que siguen con `nano` (20 minúsculas).
 */
const orderAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const orderNano = customAlphabet(orderAlphabet, 8);

const prefixes = {
  organization: "org",
  member: "mem",
  contact: "ct",
  consentimientoContacto: "cons",
  conversation: "cv",
  message: "msg",
  lead: "ld",
  stage: "stg",
  leadStageEvent: "lse",
  credentials: "cred",
  agentProfile: "agp",
  kbEntry: "kb",
  template: "tpl",
  testRun: "run",
  testCase: "case",
  mediaAsset: "ma",
  // 015 — motor de agenda
  calendarSettings: "cal",
  booking: "bk",
  offeredSlot: "ofs",
  zoomCredentials: "zcred",
  googleCredentials: "gcred",
  // 016 — atribución de anuncios
  adAttribution: "att",
  conversionEvent: "cve",
  capiSettings: "capi",
  // Ajustes → IA (issue #85)
  aiCredentials: "aicred",
  // 021 — despacho al cerebro
  dispatch: "dsp",
  // 026 — el aviso de que una conversación se eliminó
  olvido: "olv",
  // 047 — eventos de webhook guardados antes de procesarse
  webhookEvent: "whe",
  // 049 — respuestas rápidas
  quickReply: "qr",
  // 050 — notas internas del hilo
  conversationNote: "nota",
  // 069 — API pública v1, MCP y su OAuth
  apiKey: "ak",
  oauthClient: "vc",
  oauthGrant: "og",
  oauthToken: "ot",
  // 070 — chats fijados
  conversationPin: "pin",
  // 072 — reacciones a mensajes
  messageReaction: "rx",
  inventoryItem: "sku",
  // 094 — códigos de descuento y sus canjes
  promoCode: "prom",
  promoRedemption: "pcan",
  promoAward: "paw",
  orderCostAuthorization: "oca",
  priceCostAuthorization: "pca",
  // 081 — categorías del catálogo
  inventoryCategory: "icat",
  inventoryFamily: "ifam",
  inventoryMovement: "imv",
  // 080 — respaldo del catálogo previo a una importación CSV
  inventoryImportBackup: "iib",
  order: "ord",
  orderLine: "orli",
  orderStatusEvent: "orse",
  orderChangeEvent: "ochg",
  // 076 — la IA volvió sola a una conversación en pausa
  iaVuelta: "iav",
  // 086 — direcciones de contacto y abonos de pedido
  contactAddress: "cad",
  orderPayment: "pay",
  // 109 — devoluciones manuales de un pedido
  orderRefund: "rfd",
} as const;

export type IdKind = keyof typeof prefixes;

export function newId(kind: IdKind): string {
  return `${prefixes[kind]}_${nano()}`;
}

/** 080 — ID corto y legible para pedidos. Ver `orderAlphabet`. */
export function newOrderId(): string {
  return `${prefixes.order}_${orderNano()}`;
}
