# Plan

- `send_request` (organización, conversación, clave) como única fuente de
  dedupe; `src/server/inbox/envio-unico.ts` envuelve los tres envíos.
- Acuse huérfano: error propio que usa el reintento existente de `webhook_event`.
- Migración aditiva única generada con `pnpm db:generate`.
- Reversión: la versión anterior ignora la tabla y los índices.
