# 091 — Directorio ampliado y ficha del contacto (T6 de la tanda 1 del #14)

**Tipo:** ligero · **Estado:** implementado · **Migración:** ninguna (usa el esquema 0040 de la spec 086)

## Qué cambia

1. **Directorio ampliado** (`GET /api/contacts`): cada fila suma datos, sin
   romper la búsqueda, el filtro por etapa ni la paginación actuales y sin N+1:
   - **ciudad**: la de la dirección principal del contacto (`contact_address.city`
     con `is_primary = true`); `null` si no hay dirección principal.
   - **origen**: `contact.origin`, ya serializado por `serializeContact`; la UI lo
     muestra con su etiqueta en español (`ETIQUETA_ORIGEN`).
   - **pedidos**: cantidad de `customer_order` que NO son `borrador` ni
     `cancelado`. Se calcula con `count(*)` en la misma consulta.
   - **saldo**: saldo pendiente TOTAL del contacto (centavos), sumando los
     pedidos que T2 define cobrables (Confirmado, Preparando, Entregado) con
     `resumenDeCobro` sobre el pagado de `sumaDeAbonos`; la columna solo aparece
     cuando es > 0, formateada con la moneda de la organización.
   Ciudad, origen y pedidos viajan como subconsultas correlacionadas en el mismo
   `SELECT`; el saldo se calcula aparte **por lote** para los ≤200 contactos de
   la página (una consulta, `inArray(contactId, …)`), reutilizando T2 sin
   reimplementar la fórmula. El teléfono sigue siendo opcional y un contacto sin
   él no desaparece del listado.
2. **Ficha del contacto** (panel lateral de Contactos, pestaña Detalles): sección
   **Direcciones** con la lista (la principal marcada), crear, editar, eliminar y
   «Marcar como principal», y el **saldo pendiente total** del contacto (solo si
   es > 0). Usa las rutas de T1 (`/api/contacts/[id]/addresses`): no se duplica
   el servidor. Errores visibles (`role="alert"`) y estado vacío claro («Sin
   direcciones»).
3. **Historial de compras**: la pestaña Pedidos ya muestra el saldo **por pedido**
   (con su folio y el botón que abre Cobro) gracias a T2 (`AlertaSaldos`); no se
   duplica. Aquí solo se suma el total del contacto en Detalles.

## Decisiones

- **Cálculo en SQL, no en JS**: ciudad y pedidos salen de subconsultas
  correlacionadas en la misma consulta del directorio (2 consultas fijas en
  total: etapas de lead + contactos). La suite Postgres lo comprueba contando
  consultas con una conexión instrumentada: el número no crece con el número de
  contactos.
- **Saldo por lote, sin reimplementar T2**: el saldo total por contacto se suma
  en `src/server/contactos-saldo.ts`, que reutiliza `ESTADOS_CON_COBRO` y
  `resumenDeCobro` (la fórmula) y `sumaDeAbonos` (el SQL del pagado) de T2. Una
  consulta con `inArray(contactId, …)` para los ≤200 contactos de la página;
  no hay una consulta por contacto. La moneda sale de `getBranding` (igual que
  `/api/orders`).
- **Vacíos honestos**: sin ciudad/origen la fila no los muestra (se omiten, no
  se llenan de «—»); teléfono («Sin teléfono») y pedidos («0») van siempre porque
  son datos ciertos; el saldo solo aparece cuando es > 0. Nunca se inventa un
  dato ausente.
- La lógica pura de presentación vive en `src/lib/contacto-directorio.ts`
  (etiquetas, recorte de vacíos, columna de saldo), probada sin navegador.

## Fuera de alcance

Cédula/RUC, exportar contactos, permisos del Miembro y filtros nuevos del
directorio.

## Pruebas

Unitarias: `contacto-directorio` (incluida la columna de saldo). Postgres:
`pnpm test:pedidos:postgres --suite=contactos-directorio` (ciudad con/sin
principal, pedidos con borrador/cancelado excluidos, saldo con abonos parciales
y anulados, aislamiento, contacto sin teléfono y sin N+1). E2E:
`pnpm e2e contactos` (guion `tests/e2e/us-contactos.md`).

## Sugerencia para T0.1

Ninguna: el esquema 086 bastó (ciudad sale de `contact_address`, el origen ya
existía y los pedidos de `customer_order`).

## Pendientes conocidos (revisión independiente)

Hallazgos P2/P3 que se dejan anotados; los P2 de carril ya se corrigieron.

- **P2 · Merge con T1 corregido.** Esta rama parte de `bf7b6a0`, anterior a las
  correcciones de T1 ya integradas en `feat/issue-14-tanda-1` (alta idempotente
  200/201 y 422 `invalid_params`). La UI trata cualquier 2xx como éxito y lee
  `error.message`, así que es compatible; falta repetir `pnpm e2e contactos`
  sobre la rama integrada tras el merge.
- **P3 · Alta idempotente silenciosa.** Con T1 corregido, un alta que ya existía
  responde 200 y la UI cierra sin avisar que no se creó nada nuevo. Correcto,
  pero silencioso (opcional: avisar «Esa dirección ya estaba guardada»).
- **P3 · Plan del `pedidos` con volumen.** Con muchos pedidos, el índice que use
  la subconsulta de `pedidos` merece revisarse (`customer_order_org_contact_created_idx`);
  no se midió con volumen real.
- **P3 · Archivados tras el `limit(200)`.** El filtro de archivados se aplica
  después del límite, como antes de T6 (heredado, no regresión).
- **P3 · Ficha solo con `PEDIDOS=on`.** Sin la bandera el nombre no abre la ficha
  (coherente con el 404 de las rutas), así que las direcciones no se alcanzan.
  Documentado en el recorrido.

