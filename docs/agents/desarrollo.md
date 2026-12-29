# Desarrollo: ejecutar, configuración y comandos

> Referencia de AGENTS.md. Léela para arrancar o depurar el entorno local, variables de entorno, banderas de despliegue y comandos de desarrollo. Las pruebas y E2E están en `docs/agents/pruebas.md`.

## Cómo correrlo

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d postgres   # Postgres local
pnpm init-env                                              # crea .env con los secretos generados (DATABASE_URL apunta a `postgres`: cámbialo a localhost para pnpm dev)
pnpm run doctor                                                # valida el entorno y prueba la base
pnpm db:migrate                                            # aplica drizzle/ en desarrollo
pnpm dev                                                   # http://localhost:3000
```

## Comandos de desarrollo

| Comando | Qué hace |
|---|---|
| `pnpm run-ts <archivo.ts\|.mjs> [args…]` | Empaqueta con esbuild (alias `@`→`src`) a `.tmp-<nombre>-<pid>.mjs`, lo ejecuta con `node --env-file=.env` si hay `.env`, pasa los argumentos y borra el temporal siempre. Las opciones por archivo (paquetes externos, banner) viven en la tabla de `scripts/run-ts.mjs`. `doctor`, `init-env`, `seed` y `test:pedidos:postgres` pasan por aquí |
| `pnpm db:generate` | Genera una migración nueva en `drizzle/` a partir de `src/lib/db/schema.ts` |
| `pnpm seed` | Carga la Ferretería El Martillo sin reset (solo si la instancia está vacía), con catálogo, movimientos y pedidos (ferretería de México, MXN) |
| `pnpm seed --cliente ferreteria --reset` | Demo completa de la Ferretería: borra los datos de dominio y siembra 14 contactos, 8 KB, Laboratorio, 5 categorías, 11 artículos, **30 movimientos** (11 altas, 5 ajustes y 14 de pedidos; `CAB-12-100` con alta, compras, merma, devolución y su pedido cancelado) y 7 pedidos ligados a los chats |
| `pnpm seed --cliente ferreteria-ec --reset` | Ferretería de Guayaquil (+593, USD): 14 contactos con direcciones, 30 artículos, 6 categorías, 19 familias y subfamilias, 14 pedidos con envíos y cobros, 3 códigos, 8 respuestas rápidas y 8 KB. Las agendas de la demo usan `America/Guayaquil`. Sin `--reset`, solo se carga en vacío (tampoco `--force` pisa un catálogo o contactos existentes) |
| `pnpm seed --cliente agencia --reset` | Demo completa de Comarca Travel (agencia de viajes de Ecuador, +593, moneda USD) con el mismo reset: 6 contactos, 13 KB, 5 categorías, 16 artículos, 26 movimientos (15 altas, 2 ajustes y 9 de pedidos) y 4 pedidos |
| `pnpm db:reset` | Deja la instancia vacía (contactos, conversaciones, leads, KB); conserva organización, dueño, marca, IA y pipeline |
| `pnpm init-env [--domain x]` | Crea `.env` desde `.env.example` con los secretos generados y `DOMAIN=localhost` (o el dominio dado); nunca pisa uno existente. Lógica en `src/server/doctor/init-env.ts` |
| `pnpm run doctor` | Una línea ✓/✗ por comprobación con el arreglo exacto: variables (mismo esquema zod de `src/lib/env.ts`), `select 1` a `DATABASE_URL`, escritura en `MEDIA_DIR` (y en el bucket con `MEDIA_STORE=bucket`) y, si hay número conectado, el token contra Meta. Sale con 1 si algo obligatorio falla. Lógica en `src/server/doctor/checks.ts` |

- `pnpm test` limita a `maxWorkers` 4 en local (`VITEST_MAX_WORKERS` para cambiarlo); en CI no hay límite.

Variables obligatorias (`src/lib/env.ts` las valida en el primer uso; cómo generar cada una, en `INSTALL-IA.md`, «Variables de entorno»):

| Variable | Para qué |
|---|---|
| `APP_BASE_URL` | URL pública; de ella sale la URL del webhook |
| `DATABASE_URL` | Postgres. La conexión fija `TimeZone=UTC`: es el invariante de tiempo del proyecto |
| `BETTER_AUTH_SECRET` | Firma de sesiones (mínimo 16 caracteres) |
| `ENCRYPTION_KEY` | Exactamente 32 bytes en base64: cifra el token de WhatsApp |
| `META_WEBHOOK_VERIFY_TOKEN` | Verify token y segmento secreto de `/api/webhooks/wa/<token>` |
| `META_GRAPH_API_VERSION` | Versión de la Graph API (tiene default `v25.0`; las cinco de arriba no) |

Opcionales con efecto grande: `META_APP_SECRET` (firma del webhook y, con `META_APP_ID` + `META_EMBEDDED_CONFIG_ID`, el canje del botón «Conectar con Meta», 066, `src/server/whatsapp/embedded.ts`), `OPENROUTER_API_TOKEN` / `OPENROUTER_MODEL` (respaldo del proveedor de IA: lo normal es Ajustes → IA, que manda sobre ellas; sin ninguna de las dos cosas el cerebro no puede pensar por `/api/bot/llm` ni hay juez del Laboratorio), `BOT_API_KEY` (abre `/api/bot/*` y firma el despacho), `BRAIN_DISPATCH_URL` (con ella y `BOT_API_KEY`, el CRM le despacha cada turno al cerebro mientras el interruptor del Agente esté encendido), `BRAIN_HEALTH_URL` (el `/health` del cerebro: «Quién responde», la guía y el permiso para encender), `ALLOW_SIGNUP`, `AUTH_TRUSTED_ORIGINS` (orígenes extra, sin comodines, que Better Auth acepta en `/api/auth/*`; no cambia `APP_BASE_URL`), `AGENT_COALESCE_MS` (la ventana del despacho) y `AGENT_COALESCE_LARGO_MS` (078: la ventana cuando el último mensaje deja la ráfaga abierta, 8 s), `WA_MOCK_ENABLED` (solo desarrollo; con él, `WEBHOOK_RETRY_FAST=1` acorta a 300 ms las esperas del reintento de webhooks para los arneses).

Banderas de despliegue (apagadas por defecto; su código viaja siempre en `main` y su migración se aplica igual):

| Bandera | Enciende |
|---|---|
| `AGENDA=on` | Motor de citas: pantalla Citas, Ajustes → Agenda, `/api/bookings`, `/api/calendar/*`, `/api/bot/availability` y `/api/bot/bookings` (`src/server/agenda/flag.ts`) |
| `CHANNELS=whatsapp,instagram,messenger,tiktok` | Canales extra: webhooks `/api/webhooks/ig`, `/api/webhooks/messenger` y `/api/webhooks/tiktok`, Ajustes → Estado, Instagram, Messenger y TikTok, credenciales por canal, distintivo en la bandeja (`src/server/channels/enabled.ts`) |
| `ATRIBUCION=on` | Guardado del `ctwa_clid`, reporte a la Conversions API de Meta, Ajustes → Anuncios y `/api/settings/capi` (`src/server/attribution/flag.ts`). El anuncio de origen se ve siempre, con o sin bandera |
| `API_V1=on` | 069 — API pública `/api/v1/*` con llaves, el MCP en `/api/v1/mcp`, su OAuth (`/api/oauth/*`, `/oauth/authorize`, `.well-known`) y Ajustes → API y MCP (`src/server/api-v1/flag.ts`). Guía: `docs/api-v1.md` |
| `PEDIDOS=on` | 080 — Inventario y pedidos manuales en `/inventory`, `/orders` y `/api/{inventory,orders}/*` (`src/server/orders/flag.ts`); apagado por defecto y 404 sin la bandera |

Apagada, cada superficie responde 404 (no 403). El despliegue en producción está en el README («Instalación»: Rutas A y B, y «Otras plataformas» con `render.yaml`, `fly.toml` y `railway.toml`) y en `INSTALL-IA.md`; no se repite aquí.
