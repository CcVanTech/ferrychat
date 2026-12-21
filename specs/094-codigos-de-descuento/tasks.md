# 094 — Tareas

- [x] Recuperar spec/checklist/pruebas auditados desde `codigos-de-descuento` en worktree dedicado desde `4b8a452`, sin tocar el worktree original.
- [x] Documentar decisiones A-01–A-07 y puerta constitucional en `plan.md`.
- [x] Añadir esquema Drizzle aditivo (`promo_code`, `promo_code_item`, `promo_code_family`, `promo_redemption`, `customer_order.promo_code/discount_minor`, `customer_order_line.line_discount_minor`) y generar `drizzle/0042_lively_puff_adder.sql`; aplicar en PostgreSQL 16 aislado.
- [x] Implementar motor puro: código/porcentaje, elegibilidad recursiva 4+ niveles, reparto exacto por mayor residuo con desempate estable, IVA mitad-arriba, moneda, vigencia por zona IANA/UTC, cupo y huella canónica.
- [x] Implementar CRUD administrativo con `scoped`, Zod, roles owner/admin, validación de selecciones por organización, pausa, edición con reglas de histórico/cupo y baja sin historial.
- [x] Implementar aplicación/retiro en borrador y vista previa persistida solo como propuesta; token de vista previa material.
- [x] Integrar confirmación transaccional con stock, canje activo, totales/líneas históricas, comparación de token, rechazo revisable y ausencia de efectos parciales; orden de bloqueo documentado.
- [x] Integrar reversión en cancelación/vuelta a borrador liberando el canje una vez, preservando snapshot, histórico y abonos; cancelar borrador sin canje no libera.
- [x] Añadir `promo.{preview,redemptions}` al detalle, descuento en DTO de pedido y `promoCodes` en Inventario; `GET/POST /api/promos`, `PATCH/DELETE /api/promos/[id]`, `PUT /api/orders/[id]/promo`, `POST /api/orders/[id]/confirm` con cuerpo opcional.
- [x] Construir pantalla Pipeline → Promociones (alta/edición/pausa/baja, productos y árbol completo de familias, alcance, vigencia/zona/cupo/red) con permisos en UI y servidor.
- [x] Integrar UI de aplicar/quitar/previsualizar y confirmación explícita en el detalle del pedido (móvil/escritorio, tokens de tema), y columna opcional Promo en Inventario.
- [x] Añadir pruebas unitarias de importes (P-05–P-08), selección/tabla (P-01), fechas/DST/cupo/roles; guardarraíl de puertas de escritura.
- [x] Añadir suite PostgreSQL `promociones` (aislamiento, roles, CRUD, snapshot, última unidad concurrente, stock fallido, cambio material, revisión, red no material, reversión, abonos, reapertura, cupo, columna Promo, bandera apagada) y registrar `--suite=promociones`.
- [x] Ejecutar `pnpm typecheck`, `pnpm lint`, `pnpm test` (2600 pruebas), `pnpm test:pedidos:postgres --suite=all` (incluye orders/cobro/envíos/panel/promociones), `pnpm build`.
- [x] Verificación en vivo con Playwright: crear OBRA10 en Pipeline → Promociones (familia de 6 niveles + producto), aplicarlo en un borrador, revisar/confirmar con diálogo, ver canje activo y columna Promo en Inventario (capturas fuera del repo).
- [ ] Revisión humana de política fiscal definitiva y de la presentación visual en dispositivos reales (la evidencia local quedó como captura temporal, no versionada).
