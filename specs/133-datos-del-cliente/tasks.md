# Tareas — 133

Orden: 1 → 2 → 3; el 4 puede ir en paralelo tras el 1. Antes de empezar, confirmar que 132 y la
semilla ya están integrados y el número de migración libre. No tocar `src/server/seed/**` ni el
compositor.

## Lote 1 — Base (migración, reglas puras, permiso)

- [ ] `src/lib/db/schema.ts`, `drizzle/0059_*.sql` y `drizzle/meta/*` (`pnpm db:generate`, revisar SQL)
- [ ] `src/lib/datos-contacto.ts`; `tests/unit/datos-contacto.test.ts`
- [ ] `contactos.exportar`: `src/lib/permisos/{catalogo,etiquetas,superficies}.ts`,
      `src/lib/equipo-vista.ts` (área y delicado), `docs/contratos/permisos/matriz-permisos.md`
- [ ] `src/server/contactos-acceso.ts`; ajustar pruebas de permisos

## Lote 2 — Ficha, alta y búsqueda

- [ ] `src/server/contacts.ts`, `src/server/contactos-directorio.ts`
- [ ] `src/server/http/{contacts,contact}.ts` (entrada, salida, repetidas, credenciales)
- [ ] `src/lib/types.ts`, `src/lib/contacto-directorio.ts`
- [ ] `src/components/contacts/datos-contacto.tsx` (compartido), `contacto-panel.tsx`,
      `contacts-client.tsx`, `new-contact-dialog.tsx`, `src/components/inbox/contact-panel.tsx`
- [ ] `src/server/privacidad/{datos,pdf}.ts`
- [ ] Unitarias y `tests/postgres/datos-cliente.test.ts`; `privacidad-exportacion.test.ts`
- [ ] Propuesta visual aprobada antes del código de pantalla (`docs/design/reglas.md`)

## Lote 3 — Exportar e importar

- [ ] `src/lib/contactos-csv.ts`, `src/server/contactos-exportar.ts`,
      `src/app/api/contacts/export.csv/route.ts`
- [ ] Botón en `src/app/(app)/contacts/page.tsx` y `contacts-client.tsx`
- [ ] `src/lib/contact-import.ts`, `src/server/contacts-import.ts`,
      `src/app/api/contacts/import/route.ts`, `import-contacts-dialog.tsx`
- [ ] `tests/unit/contactos-csv.test.ts`, `importar-*.test.ts`, casos Postgres

## Lote 4 — Nota de cobro

- [ ] `src/lib/seguimiento-cobro.ts`, `src/server/orders/{seguimiento-cobro,historial-comercial}.ts`
- [ ] `src/app/api/orders/[id]/payment-follow-up/route.ts`
- [ ] `src/components/orders/cobro-pedido.tsx` y tipos en `orders-client.tsx`,
      `src/components/inbox/panel-pedidos-detalle.tsx`
- [ ] Revisar respuestas que devuelven `customerOrder`; `tests/postgres/seguimiento-cobro.test.ts`

## Lote 5 — Cierre

- [ ] Guiones y arneses E2E (`tests/e2e/us-{contactos,importar,seguimiento-cobro}.md`,
      `scripts/e2e-{contactos,importar,seguimiento-cobro}.mjs`), incluidos caminos infelices
- [ ] Prueba manual en Excel en español (abrir, editar, guardar, reimportar)
- [ ] `CHANGELOG.md` con «Actualizar desde…»
- [ ] `pnpm typecheck && pnpm lint && pnpm test`, `pnpm build`
- [ ] Revisión independiente de permisos y datos
