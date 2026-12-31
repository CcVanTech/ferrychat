# Contratos públicos

> Referencia de AGENTS.md. Léela antes de cambiar cualquier forma, código o cabecera de `/api/bot/*`, despacho, webhooks, `/api/health` o `/api/events`; el contrato manda igual que el código.

## Contratos públicos

**`/api/bot/*`** — header `X-API-Key` (o `Authorization: Bearer`, lo que manda un SDK de OpenAI) igual a `BOT_API_KEY` (mínimo 16 caracteres; sin ella todo responde 401). 1200 llamadas por minuto autenticadas; 30 fallos por minuto por IP y luego 429. Los 409 vienen tipados: `ai_paused`, `window_closed`, `sandbox_violation`, `message_limit` (022: el canal no admite más mensajes hasta que el cliente escriba). Respeta `conversation.ai_enabled` y `handoff_at`. El contrato completo está en `docs/openapi.json` (servido en `GET /api/bot/openapi.json`), con versión propia en `info.version` (3.0.0), distinta de la del producto y de la de la API v1.

| Endpoint | Para qué |
|---|---|
| `GET /api/bot/context?waIdentity=…` | Contacto, etapa, ficha, handoff, ventana de 24 h y (con AGENDA) citas |
| `POST /api/bot/messages` | Responder; sale por `inbox/send.ts` marcado como IA |
| `GET /api/bot/profile` | Perfil del agente, knowledge base, `role`, `tools` y `llm` (`{path, model}`, o `null` sin IA) |
| `POST /api/bot/llm/{ruta}` | 036 — Proxy compatible con OpenAI hacia el proveedor de Ajustes → IA; cuerpo y respuesta tal cual, salvo las redirecciones (contrato 3.0.0, spec 142). 402 `sin_credencial` sin IA, 502 `direccion_del_proveedor` si redirige o la dirección lleva credenciales (no se sigue), 504 `proveedor_sin_respuesta` si no contesta |
| `PUT /api/bot/ficha` | Guardar lo que el bot descubre del lead (claves libres) |
| `POST /api/bot/stage` | 038 — Mover al lead a una etapa abierta siguiente (`lead.nextStages` del contexto), con la herramienta `etapa` encendida. 409 `etapa_no_permitida`, `herramienta_apagada`, `ai_paused` |
| `POST /api/bot/handoff` | Devolver la conversación a un humano |
| `POST /api/bot/typing` | Marcar leído y «escribiendo…» |
| `GET /api/bot/media/{mediaId}` | Descargar un adjunto entrante sin tocar Meta |
| `POST /api/bot/reset` | Reiniciar una conversación de pruebas |
| `GET /api/bot/availability` | Con AGENDA: huecos para ofrecer (quedan registrados como ofrecidos) |
| `POST` · `PATCH /api/bot/bookings` | Con AGENDA: reservar (201) o mover (200) solo un hueco ofrecido |

Documentación: README («Tu agente al lado del CRM»), `docs/migrar-a-2.0.md`, guion `tests/e2e/us-bot-api.md`, pruebas `tests/unit/bot-*.test.ts` y, para la agenda, `specs/015-motor-agenda-universal/contracts/agenda.md`.

**Despacho (CRM → cerebro)** — con `BRAIN_DISPATCH_URL`, un `POST` firmado (`X-Vocero-Signature: sha256=<HMAC-SHA256 del cuerpo crudo con BOT_API_KEY>`, `X-Vocero-Dispatch-Id`, `X-Vocero-Organization`) con la ráfaga de la conversación: `dispatchId`, `organization`, `conversation` (`channel`, ventana), `contact` (`identity`) y `messages`. 2xx = recibido; 429 y 5xx se reintentan (tres intentos); otro 4xx no, y la conversación pasa a un humano (`handoff_reason = error`). `messages` nunca viaja vacío, y un mensaje puede ser anterior a la última respuesta del cerebro (025). Contrato en `specs/021-despacho-estandar/contracts/despacho.md`, guion `tests/e2e/us-despacho.md`, arnés `scripts/e2e-despacho.mjs`.

**Webhooks de entrada** — `GET`/`POST /api/webhooks/wa/[token]` (contrato en `specs/001-vocero-core/contracts/webhook.md`); `/api/webhooks/ig/[token]` y `/api/webhooks/messenger/[token]` aceptan Meta o Zernio por la misma URL y existen solo con su canal en `CHANNELS` (specs 014 y 017); `/api/webhooks/tiktok/[token]` acepta solo Zernio (spec 022). Un evento de Zernio se reparte por plataforma llegue a cuál de las tres llegue, y su firma se verifica en `isAuthenticZernioDelivery` (`src/server/zernio/dispatch.ts`): vale cualquier secreto de Zernio de la organización, o el del webhook que Zernio tiene hacia esta instancia. Tras validar, el evento se guarda y se responde 200; el procesamiento es asíncrono y se reintenta si falla. 047 — Solo si no se pudo guardar se responde 503, para que la fuente reintente (enmienda en `specs/001-vocero-core/contracts/webhook.md`).

**`GET /api/health`** — `{"ok":true,"version":"X.Y.Z","commit":"…","commitVerified":true|false,"features":{"agenda":bool,"channels":["whatsapp",…],"atribucion":bool,"media":"disco"|"bucket"},"mediaWritable":bool,"webhooks":{"pendientes":n,"agotados":n}|null,"secretsReadable":true|false|null}`; 503 `db_unavailable` sin base. 047 — `webhooks` cuenta los eventos de entrada que no han entrado (en reintento y agotados); no baja `ok`. `secretsReadable: false` = la `ENCRYPTION_KEY` no abre los secretos guardados; tampoco baja `ok` (la Bandeja sigue recibiendo y se reconecta desde Ajustes). Las rutas internas que necesiten uno responden 409 `encryption_key_mismatch`. `features` sale de las mismas banderas que deciden los 404 (`AGENDA`, `CHANNELS`, `ATRIBUCION`) y de `MEDIA_STORE`; `mediaWritable: false` no baja `ok` ni el código. **`GET /api/events`** — SSE autenticado por sesión (`specs/001-vocero-core/contracts/sse.md`). La API interna (`specs/001-vocero-core/contracts/api.md`) no es contrato público: la consume solo la UI de este repo.
