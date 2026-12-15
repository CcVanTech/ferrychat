# E2E — Inventario y pedidos manuales (080)

Arnés: [`scripts/e2e-pedidos.mjs`](../../scripts/e2e-pedidos.mjs). Spec:
[`specs/080-pedidos-inventario/spec.md`](../../specs/080-pedidos-inventario/spec.md).

Precondición: app viva sobre una base migrada, con `PEDIDOS=on`,
`WA_MOCK_ENABLED=true` y `META_GRAPH_BASE_URL` apuntando al wa-mock de la
propia app (`http://<host>:<puerto>/api/dev/wa-mock/graph`). No hace falta
cerebro ni llave de IA. El arnés no envía nada a WhatsApp real: el wa-mock
intercepta la Graph API. Para el smoke completo, enciende también
`CHANNELS=whatsapp,instagram`, apunta `IG_GRAPH_BASE_URL` al mismo mock y
configura `META_APP_SECRET` y `META_WEBHOOK_VERIFY_TOKEN` sintéticos tanto
en la app como en el arnés. El entrante firmado de Instagram crea un
contacto sin teléfono; el alta manual de contactos exige uno.

```bash
BASE_URL=http://localhost:3000 \
E2E_EMAIL=duena@negocio.test E2E_PASSWORD='…' \
node scripts/e2e-pedidos.mjs
```

`BASE_URL` también acepta el nombre histórico `APP_BASE_URL`; las credenciales
salen de `E2E_EMAIL` / `E2E_PASSWORD`. Todo lo que crea lleva un sufijo por
corrida, así que se puede repetir sobre la misma base. Con `pnpm e2e pedidos --sin-ui` (o `E2E_SIN_UI=1`) se
salta el smoke de navegador (CI sin Chromium). Sale con código 1 si algún check
falla.

## D1 — El borrador no descuenta; la confirmación sí

1. Se crea un artículo con stock 3 y mínimo 2.
2. Un entrante por el wa-mock abre la conversación; desde ella se crea un
   borrador de 2 unidades con dirección.
3. El pedido queda en `borrador`, con `totalMinor = 0` (todavía no hay
   snapshot) y **el stock sigue en 3**. No hay movimiento de confirmación.
4. Confirmar responde `changed: true`; el stock baja a 1 y aparece **un**
   movimiento `confirmacion` ligado al pedido (`-2`, saldo 1).
5. El total confirmado es el snapshot: `2 × 10.00 = 20.00`, no un recálculo.

## D2 — Estados humanos

6. Confirmado → `preparando` → `entregado`, cada paso por acción humana y con
   su evento en el historial.
7. Un pedido `entregado` **no** se puede cancelar: 409 `invalid_state`, sin
   movimiento de cancelación.

## D3 — Cancelación con reversa única

8. Segundo pedido de 1 unidad: confirmar deja el stock en 0.
9. Cancelar lo repone a 1 con **un solo** movimiento `cancelacion` (`+1`,
   saldo 1).
10. Cancelar otra vez es idempotente (`changed: false`) y no duplica el
    movimiento.

## D4 — Un pedido, tres vistas

11. El mismo ID (`ord_…`; la longitud no es contrato) aparece en
    `GET /api/orders` (pantalla Pedidos) y en
    `GET /api/orders?contactId=…`, que es exactamente lo que consulta el
    detalle del trato en Pipeline.

## D5 — Camino infeliz: vender más que la existencia

12. Un borrador de 5 unidades con stock 1 se crea (crear no descuenta).
13. Confirmarlo responde 409 `insufficient_stock`.
14. El pedido sigue en `borrador`, sin totales, **sin ningún movimiento** y
    con el stock intacto: no queda una venta a medias.

## D6 — Smoke de UI (Playwright)

15. En la Bandeja, el panel **Pedidos** de la conversación crea un borrador
    buscando el artículo en **Buscar en catálogo**, agregando una unidad,
    eligiendo **Entrega a domicilio** y escribiendo la dirección.
16. El detalle `/orders?pedido=…` muestra el **total estimado** del borrador
    (no `USD 0.00`), el importe del renglón y el botón **Confirmar pedido**.
17. Tras confirmar, el detalle muestra el total congelado y deja de ofrecer
    la confirmación, sin errores de JavaScript.
18. Inventario avisa **Stock bajo** cuando la existencia llega al mínimo.

## D7 — Recuperación de pedidos

19. Cancelar un confirmado repone el stock; reabrirlo (`cancelado → borrador`)
    lo deja en borrador **sin tocar el stock ni crear movimientos**. Un
    `entregado` no se reabre (409).
20. UI: en la Bandeja, **Más acciones → Cancelar pedido…** muestra el aviso
    «Deshacer»; deshacer deja borrador sin
    tocar el stock. «Reabrir como borrador» aparece en un cancelado y **no**
    en un entregado (que tampoco ofrece «Cancelar pedido»).

## D8 — Movimientos paginados

21. `GET /api/inventory/movements?itemId=…&pagina=N` responde
    `{items,total,pagina,paginas}` (20 por página); una página fuera de rango
    sirve la última; `pagina=0` o ilegible es 400.
22. UI: `/inventory?vista=movimientos` muestra «N movimientos · Página X de Y»
    con los números de la API, navega a la página 2 y el filtro por tipo
    vuelve a la 1.

## D9 — Formulario de ajuste

23. Segmentado Agregar / Quitar / Fijar existencia, vista previa
    («Existencia 5 → 2», «… (ajuste +3)»), botón que refleja la cantidad
    («Quitar 1», «Fijar en N») y bloqueo de quitar más que la existencia o de
    fijar la misma. Aplicar registra «Motivo: nota» en la trazabilidad.

## D10 — Pedido manual sin WhatsApp y Guardar y preparar

24. En **Pedidos → Nuevo pedido**, se busca y elige al contacto de Instagram
    sin teléfono. Se crea un borrador desde el catálogo y se confirma. Una
    lectura de la API comprueba que el pedido pertenece al contacto y no
    tiene una conversación ligada.
25. En el pedido confirmado se cambia la dirección y se añade una nota.
    Se simula HTTP 500 solo en el PATCH de esas dos ediciones. **Guardar y
    preparar** muestra el error, conserva ambos campos escritos y no intenta
    el PATCH de estado. Una lectura real verifica que sigue `confirmado` con
    la dirección y la nota anteriores.
26. Al retirar la simulación y reintentar, la API devuelve el pedido en
    `preparando` con la dirección y la nota nuevas.

El flujo de dominio de D1–D5 no depende del navegador.

## Cómo levantar una instancia aislada

Para no tocar la instancia del dueño (3300/55432), usa puertos libres y una
base temporal. Ejecuta la receta desde una copia del código sin el `.env`
de otra instancia, con las dependencias instaladas:

```bash
docker run -d --rm --name ferrychat-pedidos-pg \
  -e POSTGRES_PASSWORD=pedidos -p 127.0.0.1:55433:5432 postgres:16-alpine

DATABASE_URL='postgresql://postgres:pedidos@127.0.0.1:55433/postgres?options=-c%20timezone%3DUTC' \
  pnpm db:migrate

export META_WEBHOOK_VERIFY_TOKEN='e2e-pedidos' META_APP_SECRET='e2e-pedidos-meta-secret'
export IG_GRAPH_BASE_URL=http://127.0.0.1:3400/api/dev/wa-mock/graph

APP_BASE_URL=http://127.0.0.1:3400 DATABASE_URL='…' \
BETTER_AUTH_SECRET='e2e-pedidos-secret-123456' \
ENCRYPTION_KEY="$(openssl rand -base64 32)" \
META_GRAPH_API_VERSION=v25.0 \
WA_MOCK_ENABLED=true META_GRAPH_BASE_URL=http://127.0.0.1:3400/api/dev/wa-mock/graph \
OPENROUTER_BASE_URL=http://127.0.0.1:3400/api/dev/ai-mock \
PEDIDOS=on CHANNELS=whatsapp,instagram \
  pnpm dev --turbo -H 127.0.0.1 -p 3400

# Con las mismas variables exportadas en la terminal del arnés:
BASE_URL=http://127.0.0.1:3400 pnpm e2e pedidos
```

Al terminar: `docker rm -f ferrychat-pedidos-pg` y detén el proceso de la app.
