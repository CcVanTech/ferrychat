# 140 — Promociones en Gestión comercial

**Carril ligero.** Promociones deja de ser pestaña de Pipeline y pasa a ser
sección propia del grupo «Gestión comercial», con su ruta e icono.

- Ruta `/promotions` (detrás de `PEDIDOS`, igual que Inventario y Pedidos),
  con encabezado propio «Promociones» y el componente `Promociones` reutilizado
  (`src/components/pipeline/promociones.tsx`). Sin cambios en `/api/promos*`
  ni en el modelo de datos; sin migración.
- Menú: ítem «Promociones» con icono `BadgePercent` en «Gestión comercial»,
  después de Inventario y Pedidos y antes de Campañas y Resultados. Solo
  aparece con `PEDIDOS`; con permisos efectivos exige `promociones.aplicar`
  vía `paginaPermitida`.
- Pipeline queda solo con el tablero: sin pestañas ni estado `vista` en la URL,
  con «Nuevo trato» y «Gestionar etapas» siempre visibles. Se retiran de
  `pipeline-client` las props y el render de Promociones y de `pipeline-tablero`
  la lectura de la vista.
- **Compatibilidad:** `/pipeline?vista=promociones` redirige en el servidor a
  `/promotions` (sin parpadeo del tablero). El resto de parámetros del tablero
  se conserva como antes.

**Permisos:** ver la página exige `promociones.aplicar` (y `pedidos.ver` por
su dependencia del catálogo); administrar, `promociones.gestionar`; analizar
costos, además `inventario.costos`, exactamente como en la pestaña anterior.
Con `PEDIDOS` apagada, `/promotions` y `/pipeline?vista=promociones` dan 404 y
el ítem no existe en el menú.

**Puerta constitucional:** sin migraciones ni terceros; no cambian
`/api/bot/*`, el despacho, la API v1 ni los contratos publicados.

**Verificación:** `tests/unit/nav.test.ts`, `tests/unit/pipeline-tablero.test.ts`
y `tests/unit/permisos-superficies.test.ts`; E2E
`scripts/e2e-promociones-seccion.mjs` y actualizaciones de
`e2e-promociones-dialogo.mjs`, `e2e-fechas.mjs` y `e2e-pipeline-partes.mjs`
(guiones [Promociones](../../tests/e2e/us-promociones.md) y
[Fechas](../../tests/e2e/us-fechas.md)).
