# AGENTS.md — Guía de FerryChat para agentes y personas

FerryChat es un CRM de WhatsApp open source (MIT) y self-hosted: bandeja en tiempo real, pipeline kanban, el perfil y el conocimiento del agente, y un Laboratorio donde clientes simulados lo evalúan antes de hablar con clientes reales. Desde la 2.0 el CRM no trae agente (036): contesta un cerebro conectado al lado (Nea u otro) por el despacho y `/api/bot/*`. Sin cerebro, es un CRM de bandeja manual. Esta guía sirve igual para Claude Code, Codex, OpenCode o una persona: no depende de skills, scripts ni plugins de ningún asistente.

## Principios inviolables

- **Una instancia = un negocio.** Self-hosted; aun así, toda tabla de dominio lleva `organization_id` y toda consulta pasa por `scoped()`.
- **Solo WhatsApp Cloud API oficial.** Nada de Baileys ni sesiones web. Todo tráfico a Meta pasa por `src/lib/meta/client.ts`.
- **Secretos cifrados en reposo** (AES-256-GCM, `src/lib/crypto/`); jamás al cliente ni a logs. Los tokens de WhatsApp y del proveedor de IA solo enseñan sus últimos 4.
- **El token de WhatsApp nunca sale del CRM.** Un bot externo conversa a través de `/api/bot/*`, no con Meta.
- **Soberanía.** El núcleo depende solo de Postgres + WhatsApp Cloud API + un proveedor LLM OpenRouter-compatible opcional. Cualquier tercero entra como conector opcional tras bandera, apagado por defecto (`docs/adr-001-canales-opcionales.md`, `docs/adr-002-conectores-de-agenda.md`).
- **Español** en código, comentarios, UI y documentación.
- La autoridad máxima es `.specify/memory/constitution.md`; ante un conflicto, gana la constitución.

## Referencias bajo demanda (obligatorias según el disparador)

Esta raíz guarda los principios, los invariantes y las reglas operativas. El detalle íntegro de referencia vive en `docs/agents/`; léelo cuando el disparador aplique (las rutas de código y comandos se citan relativas a la raíz del repo):

| Referencia | Léela cuando… |
|---|---|
| [`docs/design/reglas.md`](docs/design/reglas.md) | Vayas a tocar cualquier cosa visible |
| [`docs/agents/arquitectura.md`](docs/agents/arquitectura.md) | Vayas a tocar o ubicar código en `src/`, `tests/`, `scripts/`, `drizzle/`, `specs/` o `docs/` sin conocer la carpeta; stack, mapa del código y almacenamiento |
| [`docs/agents/desarrollo.md`](docs/agents/desarrollo.md) | Arranques o depures el entorno local, o necesites comandos, variables de entorno o banderas de despliegue |
| [`docs/agents/registro.md`](docs/agents/registro.md) | Registres algo en el servidor o depures con los logs (`console.*` está prohibido) |
| [`docs/agents/pruebas.md`](docs/agents/pruebas.md) | Escribas o corras pruebas Vitest o E2E, arneses `scripts/e2e-*.mjs` o depures un fallo de verificación |
| [`docs/agents/flujo-peticion.md`](docs/agents/flujo-peticion.md) | Modifiques ingesta, despacho, envío, webhooks, estados o tiempo real (el recorrido de un mensaje de WhatsApp) |
| [`docs/agents/contratos.md`](docs/agents/contratos.md) | Cambies o consumas `/api/bot/*`, el despacho CRM → cerebro, webhooks de entrada, `/api/health` o `/api/events` |
| [`docs/agents/contribuir-release.md`](docs/agents/contribuir-release.md) | Abras un PR, toques ramas/CI/workflows, versiones, releases o dependencias; o necesites el detalle de specs y guiones/arneses E2E para cambios de comportamiento, datos o contratos |

## Verificación al cerrar

Mientras programas: `pnpm typecheck` y las pruebas de lo tocado (`pnpm test:cambios [base]`). Al terminar: una vez `pnpm typecheck && pnpm lint && pnpm test`; `pnpm build` solo si el CI no lo cubre o si tocas configuración, dependencias, rutas o el build. Detalle de CI, releases y contribución en [`docs/agents/contribuir-release.md`](docs/agents/contribuir-release.md).

**Validación por riesgo**: matriz de qué correr mientras iteras y al cerrar, E2E por escenario cuando exista, una sola repetición solo tras diagnosticar y sin sleeps fijos ni perder salida por pipes en [`docs/agents/pruebas.md`](docs/agents/pruebas.md) (§ Matriz de validaciones). Ante duda, cierre completo; nunca se relaja el CI.

**Specs y E2E obligatorios**: si tocas el modelo de datos o un contrato publicado, ciclo completo en `specs/NNN-nombre/`; comportamiento observable nuevo sin eso, `spec.md` ligero; amplía o escribe su guion en `tests/e2e/` y, si se puede, su arnés en `scripts/e2e-*.mjs`, córrelo contra la app con mocks (`.env.e2e.example`) y prueba también el camino infeliz; arreglos, refactors y dependencias quedan exentos (Principio VI de la constitución). Detalle en `docs/agents/contribuir-release.md` (puntos 3-4).

## Invariantes al modificar

- **Identidad del contacto**: la llave estable es `contact.wa_identity` (teléfono normalizado 521→52, `bsuid:<id>`, `ig:<id>`, `fb:<id>`, `tt:<id>`); `phone` es opcional. Nunca asumas que un contacto tiene teléfono.
- **Alcance de organización**: `organization_id` NOT NULL en toda tabla de dominio y toda consulta construida con `scoped()` de `src/lib/db/tenant.ts`.
- **Zod en todo input externo** (body, query, webhooks, respuestas del LLM). Un 422 lleva el detalle; la salida del modelo se extrae con tolerancia y reintentos: un hipo del proveedor nunca tumba el turno.
- **Migraciones aditivas**: cambia `src/lib/db/schema.ts`, corre `pnpm db:generate`, revisa el SQL y súbelo con el cambio. Se aplican al arrancar el contenedor; una instalación vieja debe actualizar sin pasos manuales (si no, es versión mayor).
- **Sandbox y ventana**: una conversación `is_test` jamás toca la API real (el sender lanza; es un guardarraíl, no un bug) y el texto libre solo sale dentro de la ventana del canal tras el último entrante: 24 h en WhatsApp, Instagram y Messenger, 48 h en TikTok. Nunca escribas «24 h» en el núcleo: pregunta `windowMsFor(channel)` (`src/server/channels/capabilities.ts`). 024 — Instagram y Messenger declaran además una ventana humana (`humanAgentWindowMs`, 7 días): quién puede escribir y con qué etiqueta lo decide `replyWindow` (`src/server/inbox/window.ts`) y lo aplica `assertReplyWindow` en el pre-vuelo del envío; la IA nunca usa la etiqueta de agente humano. El texto generado por IA sale sin formato en los canales con `textFormat: "plain"` (`src/lib/social-text.ts`, aplicado en `sendText`).
- **Los límites de un canal se declaran, no se incrustan** (022): ventana, forma de reabrirla, longitud del texto y tope de mensajes viven en `CHANNEL_CAPABILITIES`. El envío los pregunta y falla antes de llamar a la plataforma, con un `SendError` propio (`window_closed`, `message_limit`, `text_too_long`). Igual en la agenda: una cita de prueba nunca llega a un conector.
- **Una sola puerta por invariante**: `lead.stage_id` solo se escribe en `src/server/leads/stage-history.ts` (una prueba escanea `src/`); el tráfico a Meta solo por `src/lib/meta/client.ts`; el LLM solo por `src/lib/ai/` (el proxy `/api/bot/llm` resuelve el proveedor ahí y no interpreta el cuerpo).
- **El CRM no contesta solo** (036): no reintroduzcas un turno dentro del proceso. Contesta el cerebro, y el interruptor `agent_profile.enabled` decide si se le despacha; encenderlo exige despacho configurado y `/health` sano (409 `sin_cerebro`).
- **Idempotencia**: dedup por `wa_message_id` UNIQUE, estados monotónicos, seeds y migraciones re-ejecutables.
- **Mocks** (`src/app/api/dev/*`) solo con `WA_MOCK_ENABLED=true` y fuera de producción (`src/lib/dev-guard.ts`); jamás como fallback en runtime.
- **`/api/bot/*` y el evento de despacho son contrato público**: no cambies formas ni códigos sin versionar. Agregar una llave cabe; quitar o renombrar, no. El evento solo se arma en `armarEvento` (`src/server/brains/contract.ts`): se firma el JSON tal como sale, y `tests/unit/despacho-contrato.test.ts` fija un cuerpo y su firma byte a byte.
- **Bandeja primero, cerebro después**: un despacho se encola solo cuando el mensaje ya está guardado. Lo que falle después no pierde el mensaje; lo deja con una persona.
- **«Sin responder» no es «sin entregar»** (025): quien lleva el turno anota el id del entrante que lo provoca —el despacho, en `dispatch.message_ids`— y lo debe hasta que el cerebro lo reciba o una persona conteste. Un saliente del agente no salda un mensaje que no leyó; uno de una persona (`ai_generated = false`) sí. Un despacho sin mensajes se descarta, nunca se entrega.
- **Módulos opcionales** van tras bandera, apagados por defecto, con superficie en 404 y migración aplicada igual. Nunca en una rama aparte.
- **UI con tokens**: colores por variables de `globals.css` mapeadas en `tailwind.config.ts` (`bg-background`, `text-foreground`, `bg-primary`, `text-muted-foreground`…); nada de `text-white` ni hex sueltos salvo colores de marca de terceros. `tests/unit/contraste-temas.test.ts` mide los tokens reales en ambos temas. White-label: ningún «FerryChat» cableado en la UI.
- **El diseño existente manda** (`docs/design/reglas.md`): reutiliza el componente compartido; cambiar estilo, tamaño, color o patrón requiere aprobación del usuario.
- **`route.ts` solo exporta handlers** (`GET`, `POST`… y `dynamic`): la lógica va en `src/server/` para poder probarla; Next rechaza otros exports al construir.
- **Secretos de canal en reposo** (030): el secreto de firma de Zernio de Instagram, Messenger y TikTok solo se escribe con `columnasDelSecreto` y se lee con `secretoDeLaFila` (`src/server/zernio/secreto-guardado.ts`); la columna `webhook_secret` es obsoleta, nada la escribe y se quita en una versión mayor. Un secreto nuevo en cualquier tabla va en columnas `*_cipher`, `*_iv`, `*_tag` con `src/lib/crypto`, nunca en claro.
- **Credenciales nuevas**: placeholder `REEMPLAZA_...` en `.env.example` con guía inline; en producción van en la plataforma (runtime, no build).

Las instrucciones específicas de Claude Code están en `CLAUDE.md`.