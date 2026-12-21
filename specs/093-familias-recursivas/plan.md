# 093 — Plan

## Puerta constitucional previa

Datos org-first y consultas `scoped()`, sin integraciones ni secretos nuevos. Migración aditiva independiente de la bandera. La implementación requiere pruebas de interfaz y error en vivo además de tipos, lint, tests y build.

## Diseño

- Lista de adyacencia en `inventory_family`; `inventory_item.family_id` opcional. Dos FK compuestas impiden cruces de organización. Dos índices únicos parciales garantizan unicidad entre hermanos y raíces usando la clave de nombre normalizada del catálogo.
- [ADR 0004 propuesto](../../docs/adr/0004-arbol-de-familias.md): serializar cambios del árbol y asignaciones con un bloqueo asesor transaccional por organización tomado antes de las lecturas; no bloquear ajustes de stock ni ediciones que omiten la familia. Cada mutación del árbol lee los nodos de su organización y cada selección confirma una familia con consulta indexada.
- Índice puro de padres/hijos y recorridos iterativos; orden por nombre normalizado con desempate por ID. Conteos en una consulta agrupada y agregación por rama en memoria. La UI combina menú de ruta completa, expansión por nodo y categorías planas.
- Contrato interno: `GET /api/inventory/families` → `{families}`; cada nodo incluye `id,name,parentId,itemCount` directo. `POST` `{name,parentId?}` (201); `PATCH /families/:id` `{name?,parentId?}`; `DELETE /families/:id` `{moveTo:string|null,itemCount:number,familyCount:number}`. 403 por rol, 404 nodo ausente/apagado, 422 destino inválido/ciclo, 409 duplicado o confirmación vencida con conteos actuales. Alta y PATCH de inventario reciben `familyId?: string|null`.

## Puerta constitucional posterior al diseño

FK compuestas y ámbito en todas las operaciones nuevas; la serialización no depende de un proceso. `NO ACTION` traslada explícitamente asignaciones antes de borrar y preserva artículos. No toca mensajes ni contratos públicos. PG16 nueva/upgrade, carreras, roles, banderas y UI móvil/teclado ejercitan el diseño.
