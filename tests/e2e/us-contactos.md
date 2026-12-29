# E2E — Directorio ampliado y ficha del contacto (091)

Arnés: [`scripts/e2e-contactos.mjs`](../../scripts/e2e-contactos.mjs)
(`pnpm e2e contactos`; `E2E_SIN_UI=1` o `--sin-ui` salta el navegador). Spec:
[091 — Directorio ampliado y ficha](../../specs/091-contactos-directorio-y-ficha/spec.md).

Precondición: app viva sobre una base migrada, con `PEDIDOS=on`,
`WA_MOCK_ENABLED=true` y `META_GRAPH_BASE_URL` apuntando al wa-mock de la
propia app (`http://<host>:<puerto>/api/dev/wa-mock/graph`). No hace falta
cerebro ni llave de IA. El arnés no envía nada a WhatsApp real: el wa-mock
intercepta la Graph API.

```bash
BASE_URL=http://localhost:3109 \
E2E_EMAIL=duena@negocio.test E2E_PASSWORD='…' \
node scripts/e2e-contactos.mjs
```

`BASE_URL` también acepta el nombre histórico `APP_BASE_URL`; las credenciales
salen de `E2E_EMAIL` / `E2E_PASSWORD`. Ejecuta **solo sobre una instancia
aislada y desechable**. Con `pnpm e2e contactos --sin-ui` se salta el smoke de
navegador. Sale con código 1 si algún check falla.

## D1 — Directorio con ciudad, origen y pedidos

1. Un entrante por el wa-mock crea un contacto (origen `whatsapp`); se fija su
   origen a `instagram` con `PATCH /api/contacts/[id]`.
2. Se crean dos direcciones: la primera (con ciudad «Guayaquil») es principal;
   marcar la segunda deja una sola principal.
3. Se crea un borrador (que **no** cuenta) y un pedido confirmado (que sí).
4. `GET /api/contacts?q=<nombre>` devuelve la fila con `ciudad: "Guayaquil"`,
   `pedidos: 1`, `origin: "instagram"` y el teléfono presente.

## D2 — Camino infeliz

5. `PATCH /api/contacts/[id]` con `origin: "myspace"` responde 422 y no cambia.
6. `POST /api/contacts/[id]/addresses` sin calle responde 422 y no guarda nada
   parcial.

## D3 — Smoke de UI (Playwright)

7. En `/contacts`, la fila del contacto muestra su origen («Instagram») y su
   ciudad («Guayaquil»).
8. Al abrir la ficha (pestaña Detalles) se ve la sección «Direcciones» con la
   principal marcada; «Agregar» abre «Nueva dirección» y, al guardar, la
   dirección aparece en la lista.

El caso «contacto sin teléfono» (identidad `ig:`/`bsuid:`/`fb:`/`tt:`) no se
repite aquí: ya lo cubren la suite Postgres `contactos-directorio` y el recorrido
D10 de `us-pedidos.md`.

## Cómo levantar una instancia aislada

Misma receta que `us-pedidos.md` (puerto y base propios, `PEDIDOS=on`,
`WA_MOCK_ENABLED=true`, wa-mock), por ejemplo en el puerto 3109:

```bash
docker run -d --rm --name ferrychat-t6-pg \
  -e POSTGRES_PASSWORD=ferrychat-t6 -p 127.0.0.1:54418:5432 postgres:16-alpine

export DATABASE_URL='postgresql://postgres:ferrychat-t6@127.0.0.1:54418/postgres?options=-c%20timezone%3DUTC'
pnpm db:migrate

APP_BASE_URL=http://127.0.0.1:3109 \
BETTER_AUTH_SECRET='e2e-t6-secret-123456' \
ENCRYPTION_KEY="$(openssl rand -base64 32)" \
META_WEBHOOK_VERIFY_TOKEN='e2e-t6' \
META_GRAPH_API_VERSION=v25.0 \
WA_MOCK_ENABLED=true META_GRAPH_BASE_URL=http://127.0.0.1:3109/api/dev/wa-mock/graph \
OPENROUTER_BASE_URL=http://127.0.0.1:3109/api/dev/ai-mock \
PEDIDOS=on MEDIA_DIR="$(mktemp -d)" \
  pnpm dev --turbo -H 127.0.0.1 -p 3109

# En otra terminal:
export E2E_EMAIL='duena@negocio.test' E2E_PASSWORD='contraseña-local-de-prueba'
BASE_URL=http://127.0.0.1:3109 pnpm e2e contactos
```

Al terminar: detén la app y ejecuta `docker rm -f ferrychat-t6-pg`.
