# E2E — Recordatorio interno de cobro (095)

Arnés: [`scripts/e2e-seguimiento-cobro.mjs`](../../scripts/e2e-seguimiento-cobro.mjs). Spec: [095 — Recordatorio interno de cobro](../../specs/095-recordatorio-interno-cobro/spec.md).

Precondición: app viva de prueba (`pnpm dev`, no `next start`: los mocks se
desactivan en producción) con `PEDIDOS=on`, `WA_MOCK_ENABLED=true`,
`META_GRAPH_BASE_URL` apuntando al wa-mock de la propia app y una base
desechable. Playwright con Chromium. El arnés crea la sesión dueña, un
artículo, un contacto simulado por wa-mock y pedidos con sufijo por corrida.

```bash
BASE_URL=http://127.0.0.1:3147 pnpm e2e seguimiento-cobro
CAPTURAS_095=<carpeta> BASE_URL=http://127.0.0.1:3147 pnpm e2e seguimiento-cobro
```

## S1 — Fecha de seguimiento en Cobro

- En un pedido Confirmado con saldo, la pestaña **Cobro** muestra
  «Seguimiento de cobro» con «Sin fecha de seguimiento.».
- Escribe una fecha **pasada** y pulsa «Guardar fecha»: se guarda, se ve la
  fecha y el chip «Cobro por revisar». Prueba **hoy** (marca) y **mañana** (no
  marca). Cambiarla y «Quitar fecha» la borra y vuelve a «Sin fecha».
- Un abono **parcial** deja el pedido Abonado con saldo; la fecha se puede
  seguir cambiando.
- Borrador, cancelado y pagado no muestran la sección; la API responde
  `409 no_elegible` si se intenta fijar, cambiar o quitar.
- Una fecha inválida (`2026-02-30`) responde `422 invalid_body`.

## S2 — Pedidos → Con saldo

- Con «Con saldo» activo, el pedido con fecha de hoy o anterior muestra
  **«Cobro por revisar»** junto al estado de pago y el saldo; conserva su folio
  `PED-…` y al pulsar la fila se abre el detalle con acceso a la pestaña Cobro.
- Una fecha futura no muestra el distintivo; al llegar el día (hoy inclusive)
  sí. Sin «Con saldo» no se pinta.
- Al liquidar el pedido sale de «Con saldo» y deja de mostrar seguimiento; al
  **anular un abono** vuelve el saldo y la fecha conservada reaparece (y se
  puede quitar a mano). Al cancelar se oculta y no se puede reactivar en ese
  estado.

## S3 — Permisos, bandera y experiencia

- Un miembro de la organización puede fijar la fecha (mismo permiso que editar
  pedidos); otro negocio recibe `404`, sin sesión `401`, y con `PEDIDOS`
  apagado la ruta responde `404`.
- En 390 px, «Guardar fecha» y «Quitar fecha» miden al menos 44 px.
- No aparece nada nuevo en Bandeja, WhatsApp, hilo de la conversación ni
  notificaciones: la fecha es un metadato operativo interno.

## Nota de fechas del negocio

La fecha es civil (`AAAA-MM-DD`) y «hoy» se calcula en la zona del negocio
(`calendar_settings.timezone`), igual que «Hoy»/«Mañana» de Entrega (087) y
el filtro de fechas (097).
Si dos operadores están en zonas horarias distintas, el distintivo puede
diferir alrededor de la medianoche; este dominio no guarda zona horaria de
negocio. El servidor admite fechas pasadas, de hoy y futuras.
