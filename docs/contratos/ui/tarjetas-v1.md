# Tarjetas con selección · contrato UI v1 (issue #14, Fase 1.8)

- **Estado:** implementado en `refactor/14-tarjetas-reutilizables` (no integrado, sin push ni merge), 2026-12-23. Base `41700c8`.
- **Ficha de rama:** [tarjetas-reutilizables](../issue-14/ramas/tarjetas-reutilizables.md).
- **Enmienda de spec:** [082, sección de la casilla en tarjetas](../../../specs/082-cajon-pedido-vistas/spec.md). Sustituye «arriba a la derecha» de B1 solo en tarjetas.
- **Alcance:** casilla de selección de las tarjetas de Envíos, Inventario, «Buscar en catálogo» y cajón de pedido. Filas, tablas y Pedidos no cambian (ver «Límites por superficie»).

## Regla común

1. **Posición:** la casilla va **arriba a la izquierda** de la tarjeta y es el **primer control enfocable** (orden de Tab). Donde la esquina es una imagen, se superpone a ella con un fondo del tema detrás.
2. **Área efectiva:** al menos **44 × 44 px en pantalla** en todas las escalas de la app, incluido «chico». La compensación está en `--area-seleccion` (`src/app/globals.css`): `44px / min(--escala, 1)` más 0.02 px para que el redondeo del navegador no baje de 44.
3. **Marca visible:** casilla de **22 px nominales** en normal y ≈ 20.5 px en «chico», centrada dentro del área. La marca escala con el zoom; el área no.
4. **Sin invadir controles:** el área no cubre nombre, Saldo, chips, dirección ni el botón «⋯» / «Acciones ›». Se comprueba por solapes de caja y por `elementFromPoint`.
5. **Un solo toggle:** Espacio alterna una vez; un clic en el área alterna una vez. La tarjeta no añade un segundo disparador ni duplica el cambio.
6. **Componentes compartidos:** `SeleccionDeTarjeta` y `CLASE_AREA_SELECCION` / `CLASE_SELECCION_SOBRE_IMAGEN` en `src/components/ui/casilla.tsx`; `CasillaCatalogo` con `enTarjeta` para catálogo y cajón.

## Comportamiento por superficie

| Superficie | Implementación | Notas específicas |
|---|---|---|
| Envíos (tarjeta B3) | `SeleccionDeTarjeta` en la fila superior, con márgenes negativos (`-ml-2.5 -mr-2`) para alojar el área sin encogerla | Nombre junto a la casilla y Saldo a la derecha. Sigue la barra de lote existente. |
| Inventario (Lista y Tarjetas con selección) | `VistaConmutable` con `CLASE_SELECCION_SOBRE_IMAGEN` sobre la miniatura | Usa la misma regla que las tarjetas de Envíos. |
| Catálogo («Buscar en catálogo») | `CasillaCatalogo enTarjeta` antes que la miniatura y que el stepper | Se eliminó el `float-right` de la casilla. Agregar y quitar siguen igual. |
| Cajón de pedido (Tarjetas) | Mismo `TarjetaCatalogo` con estilo «fondo» | Seleccionar para quitar, mínimo 1, «Máx. N» y total por renglón no cambian. |

## Límites por superficie

- **Filas** (`CasillaSeleccion` sin `enTarjeta`): sin cambio. Casilla de 18 px visibles con área táctil de 44 px por pseudo-elemento.
- **Tablas:** sin cambio; la casilla maestra y las de fila conservan su comportamiento.
- **Pedidos:** su `VistaConmutable` no recibe la prop `seleccion`, así que **no hay selección en las tarjetas ni en la lista de Pedidos**. Las casillas de Pedidos aparecen solo dentro del cajón de pedido (superficie de catálogo).

## Contraste

- El anillo de **foco de la tarjeta** (1.7) tiene un mínimo medido de **12.98:1** frente al fondo en los temas predefinidos capturados. No se midió tema propio ni marca personalizada.
- El contraste de la **casilla** (marcada y sin marcar) y de su anillo de foco propio **no se midió por separado** en esta rama. Solo consta que el foco es visible en las 24 combinaciones probadas con Tab real.
- No se declara conformidad WCAG.

## Límites conocidos

- Mediciones en Chromium headless local, a 320, 390 y 1440 px para casillas, y a 1440 y 390 px para la matriz O5.
- Preferencia «chico» aplicada desde Ajustes → Apariencia.
- Revisión visual humana no registrada en el informe. La aceptación de 1.5 es provisional del usuario.
- El cintillo «esperando» reduce la lista a pocos píxeles a 320 y 390 px con datos de demo. Queda fuera de este contrato.
