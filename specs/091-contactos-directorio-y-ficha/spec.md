# 091 — Directorio ampliado y ficha del contacto (T6 de la tanda 1 del #14)

**Tipo:** ligero · **Estado:** implementado · **Migración:** ninguna (usa el esquema 0040 de la spec 086)

## Qué cambia

1. **Directorio ampliado** (`GET /api/contacts`): cada fila suma tres datos, sin
   romper la búsqueda, el filtro por etapa ni la paginación actuales y sin N+1:
   - **ciudad**: la de la dirección principal del contacto (`contact_address.city`
     con `is_primary = true`); `null` si no hay dirección principal.
   - **origen**: `contact.origin`, ya serializado por `serializeContact`; la UI lo
     muestra con su etiqueta en español (`ETIQUETA_ORIGEN`).
   - **pedidos**: cantidad de `customer_order` que NO son `borrador` ni
     `cancelado`. Se calcula con `count(*)` en la misma consulta.
   Los tres viajan en el mismo `SELECT` como subconsultas correlacionadas; el
   teléfono sigue siendo opcional y un contacto sin él no desaparece del listado.
2. **Ficha del contacto** (panel lateral de Contactos, pestaña Detalles): sección
   **Direcciones** con la lista (la principal marcada), crear, editar, eliminar y
   «Marcar como principal». Usa las rutas de T1 (`/api/contacts/[id]/addresses`):
   no se duplica el servidor. Errores visibles (`role="alert"`) y estado vacío
   claro («Sin direcciones»).
3. **Historial de compras**: ya existía (`PedidosDeContacto` / `PanelPedidos`),
   que muestra fecha, folio, estado y total por pedido. No se modifica.

## Decisiones

- **Cálculo en SQL, no en JS**: ciudad y pedidos salen de subconsultas
  correlacionadas en la misma consulta del directorio (2 consultas fijas en
  total: etapas de lead + contactos). La suite Postgres lo comprueba contando
  consultas con una conexión instrumentada: el número no crece con el número de
  contactos.
- **Vacíos honestos**: sin ciudad/origen se muestra «—»; cero pedidos es «0»
  (un dato cierto). Nunca se inventa un dato ausente.
- **El saldo NO entra** en esta tarea: depende de T2 (Cobro) y de una definición
  única de saldo; queda para la segunda vuelta.
- La lógica pura de presentación vive en `src/lib/contacto-directorio.ts`
  (etiquetas, recorte de vacíos), probada sin navegador.

## Fuera de alcance

Cédula/RUC, exportar contactos, permisos del Miembro, filtros nuevos del
directorio y saldo (ver arriba).

## Pruebas

Unitarias: `contacto-directorio`. Postgres: `pnpm test:pedidos:postgres
--suite=contactos-directorio` (ciudad con/sin principal, pedidos con
borrador/cancelado excluidos, aislamiento, contacto sin teléfono y sin N+1).
E2E: `pnpm e2e contactos` (guion `tests/e2e/us-contactos.md`).

## Sugerencia para T0.1

Ninguna: el esquema 086 bastó (ciudad sale de `contact_address`, el origen ya
existía y los pedidos de `customer_order`).
