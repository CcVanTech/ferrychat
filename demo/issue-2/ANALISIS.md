# Análisis — CcVanTech/ferrychat#2 («FerryChat fase 2: WhatsApp real + asistente IA»)

> Documento de trabajo para entender el pedido y probar una propuesta en local.
> No implementa el issue literal ni prepara despliegue. Ningún cambio fuera de `demo/issue-2/`.
> Fecha de revisión: 2026-12-04. Rama: `carlosgarcia-cagm/issue-2-demo-local`.

## 1. Qué problema quiere resolver el issue

El issue describe la fase 2 del FerryChat original (repo `indexApps`, rama `ada/vocero-crm`):
conectar **WhatsApp real** y un **asistente IA multi-negocio** que contesta clientes, con
Claude Haiku, desde un **Cloudflare Worker** con Supabase. Su diseño parte de
whatsapp-agentkit (MIT, Enrique Rocha) y propone Zernio como proveedor de WhatsApp.

Quién usa cada flujo:

| Persona | Flujo |
|---|---|
| Dueño / administrador del negocio | Configura el asistente (prompt, FAQ, horario, límites) y revisa resultados y costos |
| Asesor del equipo | Ve la bandeja, toma el control de una conversación y la devuelve al bot |
| Cliente final (WhatsApp) | Escribe; recibe respuestas del bot o de una persona |
| Agencia (implementador) | Instala una instancia por negocio y la conecta a un cerebro externo |

## 2. Lo que pide el issue, contra lo que hay en FerryChat

### 2.1 Ya existe aquí (comprobado)

| Pieza del issue | Dónde está |
|---|---|
| Recibir WhatsApp y responder 200 rápido, procesar después con reintentos | `src/server/webhooks/{recibir,procesar,worker}.ts` (outbox en Postgres, 30 s → 6 h, seis intentos) |
| Dedup de entregas repetidas | `webhook_event` y `message.wa_message_id` UNIQUE (`src/lib/db/schema.ts`) |
| Ventana de 24 h antes de texto libre | `src/server/channels/capabilities.ts:79-84` (`windowMsFor`); `src/server/inbox/window.ts` |
| Agrupar ráfagas antes de contestar | `src/server/dispatch/ventana.ts`, `AGENT_COALESCE_MS` / `AGENT_COALESCE_LARGO_MS` (AGENTS.md) |
| Tomar el control / devolver al bot | `PATCH /api/conversations/[id]` con `aiEnabled`, `pauseFor` (`1h` · `manana` · `indefinida`) y `reactivate` (`src/app/api/conversations/[id]/route.ts:13-19`) |
| Campos de estado por conversación | `src/lib/db/schema.ts:376-410`: `aiEnabled`, `handoffAt`, `handoffReason`, `aiPausedUntil`, `lastTeamOutAt` |
| Vuelta automática del bot | `src/server/inbox/reactivacion.ts` (traspaso que vence tras N horas sin el equipo; pausa con fecha vencida; al escribir el cliente) |
| Palabras que escalan a humano | `agent_profile.escalation_rules` (AGENTS.md y `src/server/bot/handoff.ts`) |
| Aislamiento por negocio | `organization_id` NOT NULL + `scoped()` (`src/lib/db/tenant.ts`) |
| Contrato del cerebro | `/api/bot/*` (`src/app/api/bot/`), `docs/openapi.json` |
| Proxy del modelo sin exponer la llave | `POST /api/bot/llm/{ruta}` (`src/server/bot/llm-proxy.ts`) |

### 2.2 Falta o no encaja (comprobado)

1. **WhatsApp por Zernio no existe en este checkout.** Comprobado:
   - `src/server/zernio/cuentas.ts:19-25`: `ZernioChannel = Exclude<Channel, "whatsapp">` y `ZERNIO_PLATFORMS` solo define `instagram`, `messenger` y `tiktok`.
   - `src/server/zernio/dispatch.ts:39-47`: `zernioTargetChannel` devuelve `null` para cualquier plataforma que no sea Instagram, Facebook/Messenger o TikTok. Un evento de WhatsApp por Zernio se descartaría.
   - WhatsApp sale solo por la Graph API de Meta: `src/lib/meta/client.ts`, `src/server/whatsapp/connect.ts`, `src/server/whatsapp/embedded.ts`.
   - `src/server/channels/enabled.ts` fija WhatsApp como canal siempre activo; Zernio es un transporte opcional para Instagram, Messenger y TikTok tras la bandera `CHANNELS`.
   - Conclusión: que Zernio exista en el checkout no prueba soporte de WhatsApp. Para WhatsApp, el camino real es Meta Cloud API.
2. **Multi-negocio en un Worker** (issue §1–2: `cuenta_externa_id → negocio_id` para varios clientes). Choca con «una instancia = un negocio» (AGENTS.md, principios). No se implementa.
3. **Claude dentro del proceso** (issue §3, «consumidor» que llama a Claude). Choca con 036: el CRM no contesta solo. El turno lo da el cerebro externo por `/api/bot/*`.
4. **Firma obligatoria.** Comprobado: `src/server/zernio/index.ts:43` (`if (!secret) return true;`). Sin secreto, la firma de Zernio se omite. Para WhatsApp, la firma solo se valida si hay `META_APP_SECRET` (AGENTS.md). El issue pide fallar cerrado. Es un hueco real, aunque no bloquea WhatsApp.
5. **Tokens y costo por respuesta.** Búsqueda en `src/lib/db/schema.ts` y `src/server/analytics/` de `tokens_in`, `tokens_out`, `costo_usd`, `modelo`: sin resultados. La medición la conoce el cerebro.
6. **Tope diario de respuestas por negocio.** No existe. Hay tope de mensajes por canal (`message_limit` en `src/server/inbox/outbound-cap.ts`, que es de la plataforma, no de costo IA) y rate-limit de API (`src/lib/rate-limit.ts`, `/api/bot/*`: 1200 llamadas/min).
7. **Prompt, FAQ y catálogo por negocio.** El CRM tiene perfil y base de conocimiento (`src/server/bot/profile.ts`, `renderKb` en `src/server/ai/prompts.ts`), no catálogo con stock ni promociones. Ese dato sigue siendo del cerebro.
8. **Aviso de IA en el primer mensaje.** Supuesto: `agent_profile.greeting` existe; no comprobé una regla de «solo en el primer mensaje».

### 2.3 Ajustes existentes frente al mockup

- Estado del asistente en la bandeja: el dato existe (`aiEnabled`, `aiPausedUntil`, `handoffAt`), pero no encontré un indicador agregado «Asistente: activo / pausado / sin cerebro» en la cabecera de la conversación. Supuesto a confirmar en `src/components/inbox/inbox-client.tsx` y `contact-panel.tsx`.
- Pantalla de agente: `src/app/(app)/agent/agent-client.tsx` y `brain-status-card.tsx` (ya muestra «Quién responde»).
- Ajustes de IA: `src/app/(app)/settings/ai/ai-client.tsx` (proveedor, modelo, llave).
- Resultados: `src/server/analytics/bot.ts` (tasa de respuesta, mediana de primera respuesta, escalamientos).

## 3. Diagramas (ASCII)

### 3.1 Flujo actual de un mensaje de WhatsApp

```
Cliente WhatsApp
      │
      ▼
Meta Cloud API ──POST──▶ /api/webhooks/wa/<token>
                              │  (token = META_WEBHOOK_VERIFY_TOKEN; firma solo si META_APP_SECRET)
                              ▼
                     webhook_event (outbox en Postgres, 200 rápido)
                              │  after() / worker con reintentos
                              ▼
                     inbox/ingest.ts  ── contacto (wa_identity), dedup wa_message_id,
                              │          anuncio de origen, lead, publish("message.new")
                              ▼
                 ¿Despacho activo? (BRAIN_DISPATCH_URL + BOT_API_KEY)
                  │ no                              │ sí y agente encendido
                  ▼                                 ▼
        Bandeja manual (persona)          dispatch/encolar.ts  (ventana de ráfaga)
                                                    │  POST firmado HMAC
                                                    ▼
                                          Cerebro externo (Nea u otro)
                                                    │  POST /api/bot/llm/* (llave en Ajustes → IA)
                                                    │  POST /api/bot/messages
                                                    ▼
                                          inbox/send.ts ─ ventana 24 h, sandbox,
                                                    │     tope de mensajes del canal
                                                    ▼
                                          Graph API de Meta ──▶ Cliente WhatsApp
```

### 3.2 Flujo propuesto para el piloto (sin Zernio, sin Worker, sin Claude dentro del CRM)

```
Cliente WhatsApp ──▶ Meta Cloud API ──▶ (flujo actual, sin cambios)
                                              │
                    ┌─────────────────────────┴──────────────────────────┐
                    ▼                                                    ▼
   [NUEVO, solo lectura] Bandeja: chip                 [NUEVO] tope diario por negocio
   «Asistente: activo | pausado hasta X | sin cerebro»   (contador de respuestas del bot;
   + botones Tomar control / Devolver al bot            decisión pendiente: dónde se aplica)
   → usan PATCH /api/conversations/[id] existente
                                                        [NUEVO, opcional] Resultados:
                                                        respuestas del bot por día y tope
                                                        (sin tokens ni costo)
```

### 3.3 Transición bot / persona

```
                 ┌──────────────────────────────────────────────┐
                 │                 BOT (ai_enabled = true)      │
                 └──────────────────────────────────────────────┘
                    │                ▲                     ▲
   Tomar control    │                │ Devolver al bot     │ reactivación automática
   (persona, PATCH  │                │ (reactivate=true)   │ · pausa vencida (aiPausedUntil)
    aiEnabled=false)│                │                     │ · traspaso vencido tras N h sin
                    ▼                │                     │   escribir el equipo
                 ┌──────────────────────────────────────────────┐
                 │          PERSONA (ai_enabled = false)        │
                 └──────────────────────────────────────────────┘
                    │
                    │ palabra de escalamiento / cerebro pide traspaso (POST /api/bot/handoff)
                    │  → handoff_at + handoff_reason
                    ▼
                 PERSONA con handoffAt (visible en «Esperando»)

   Pausas por duración: 1h · manana · indefinida (aiPausedUntil; NULL = indefinida)
   Un mensaje del cliente con la IA pausada NO la reactiva si la pausa es indefinida.
```

## 4. Recomendación de primer alcance

No implementar el issue literal. Para el piloto local:

1. **Bandeja**: chip de estado del asistente en la cabecera de la conversación y botones Tomar control / Devolver al bot. Reutiliza `PATCH /api/conversations/[id]`; no cambia contratos.
2. **Ajustes → Asistente** (en la demo, pestaña dentro de Ajustes): solo lo que el CRM ya guarda o debería guardar (`escalation_rules`, horario de atención como texto informativo, aviso de IA). El prompt y el catálogo siguen en el cerebro.
3. **Tope diario de respuestas del bot por negocio** como segundo paso, en Resultados. Requiere una decisión (§5) porque toca `/api/bot/messages`.
4. **Costo y tokens**: fuera del primer alcance hasta que el cerebro reporte uso.

## 5. Decisiones pendientes

1. ¿Se mantiene WhatsApp solo por Meta Cloud API? (Recomendado: sí. Zernio no admite WhatsApp en este checkout.)
2. ¿Dónde se aplica el tope diario: en el CRM (`/api/bot/messages` devuelve 409 con un código nuevo, que el contrato permite agregar) o en el cerebro?
3. ¿El cerebro reporta tokens y modelo por respuesta? ¿En cabecera de `/api/bot/messages` o en cuerpo? Sin eso no hay costo medible en el CRM.
4. ¿La firma de Zernio debe fallar cerrada? (Hoy `src/server/zernio/index.ts:43` la omite sin secreto.)
5. ¿El topes y el horario son por instancia (único negocio) o por canal?
6. Licencia: el issue pide crédito a whatsapp-agentkit (MIT) en `THIRD_PARTY_NOTICES.md`. Si no se porta código, basta mencionarlo en la documentación.

## 6. Qué se verificó y qué es supuesto

- **Comprobado en código**: §2.1 y §2.2, con rutas y líneas indicadas.
- **Comprobado en el issue**: los comentarios de revisión (§2 del comentario del 2026-12-04) coinciden con lo anterior.
- **Supuesto**: la ausencia de un chip de estado en la bandeja (requiere leer `inbox-client.tsx` completo); la regla de aviso de IA en el primer mensaje; las cifras de costo del issue (no verificadas).
- **No verificado**: que Zernio cambie su API para WhatsApp (fuera del checkout).
