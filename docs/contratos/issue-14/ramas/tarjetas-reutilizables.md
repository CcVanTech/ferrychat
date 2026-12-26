# Rama: `refactor/14-tarjetas-reutilizables` · Casilla de selección compartida en tarjetas (1.8)

- **Estado, fecha, responsable, SHA base y rama destino:** integrada en `feat/issue-14-tanda-1` con el merge `2731e23` (`git merge --no-ff` de `8734405`, commit `refactor(listado): unificar tarjetas y controles de selección`; padres `e8aa565` y `8734405`), 2026-12-23. Base de la rama `41700c8`. Sin push ni PR. Responsable: agente de implementación (subagente).
- **Issue, contrato y versión, IDs de criterios, spec y ADR:** Issue #14, paso 1.8 del plan de Fase 1 (`docs/contratos/issue-14/plan.md` en `feat/issue-14-tanda-1`; no está en esta rama). Contrato [tarjetas-v1](../../ui/tarjetas-v1.md). Enmienda de la spec [082](../../../../specs/082-cajon-pedido-vistas/spec.md). Sin ADR.
- **Antes → después; motivo y alternativa descartada:** la casilla de tarjeta iba arriba a la derecha (spec 082, B1) o en una esquina con un área táctil dependiente de la fila. Ahora va **arriba a la izquierda**, primera en Tab, con un área de **44 × 44 px en pantalla** compartida (`SeleccionDeTarjeta`, `CasillaCatalogo enTarjeta`, `--area-seleccion`). Motivo: una sola regla para Envíos, Inventario, catálogo y cajón. Alternativas descartadas: (a) ampliar solo el pseudo-elemento sin mover la casilla, que no cumple la posición común; (b) fijar 44 px sin compensar el zoom, que en «chico» bajaba a ≈ 40.9 px.
- **Alcance excluido y decisiones pendientes:** filas y tablas sin cambio. Pedidos no tiene selección en tarjetas. Fuera de alcance: cintillo «esperando» con pocos píxeles a 320/390, Stockaldia, Fase 2, tema propio y marca personalizada. Orden de integración decidido: primero `test/14-fechas-envios` (`e8aa565`) y después este commit (`2731e23`).
- **Datos y migración:** sin migración, sin cambios de esquema ni API, permisos o eventos. Reversión: revertir el commit (sin migración que deshacer).
- **Entradas, salidas, errores, permisos, eventos y consumidores afectados:** consumidores de `src/components/ui/casilla.tsx`: `lista/vista-conmutable.tsx` (Inventario y Pedidos Lista), `orders/envios-tab.tsx` (Envíos), `inbox/catalogo-tarjeta.tsx` (catálogo y cajón). Sin cambios de contrato público.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| Posición y orden de Tab | Dado una tarjeta de Envíos, Inventario, catálogo o cajón, cuando se renderiza, entonces la casilla está arriba a la izquierda y es el primer control enfocable | `tests/unit/casilla-seleccion.test.ts`, `tests/unit/pedidos-envios-tanda1-ui.test.ts`; `verificar-casillas.mjs` en la evidencia local | ✓ unitarias 77/77 focalizadas (2026-12-23). Tab real: 24/24 combinaciones (copia combinada) |
| Área ≥ 44 × 44 también en «chico» | Dado `data-tamano="chico"` (Ajustes → Apariencia), cuando se mide, entonces el área mide ≥ 44 px en pantalla | `e2e-envios.mjs` (área ≥ 43.99 px); `verificar-casillas.mjs` | ✓ 44.0–44.016 px en normal y chico (copia combinada) |
| Marca 22 px nominal, escala en «chico» | Dado el área de 44 px, cuando se mide la marca, entonces mide 22 px en normal y ≈ 20.45 px en chico | `verificar-casillas.mjs` | ✓ 22 y 20.45 px (copia combinada) |
| No invade controles | Dado el área, cuando se comprueba frente a texto y controles ajenos, entonces no hay solapes | `e2e-envios.mjs` (`solapa`); `verificar-casillas.mjs` | ✓ 0 solapes en 24 combinaciones |
| Un solo toggle | Dado el foco en la casilla, cuando se pulsa Espacio y luego se hace clic en el área, entonces cambia una vez cada vez | `verificar-casillas.mjs` | ✓ 24/24 |
| Pedidos sin selección en tarjetas | Dado el listado de Pedidos, cuando se renderiza, entonces no hay casilla de tarjeta | Revisión de código: `orders-client.tsx` no pasa `seleccion` a `VistaConmutable`; `e2e-pedidos.mjs` | ✓ 171/171 checks (copia combinada) |
| Filas y tablas sin cambio | Dado una fila o una tabla, cuando se renderiza, entonces conserva su casilla de 18 px y su área táctil | `casilla-seleccion.test.ts` (2 usos de `CasillaSeleccion` en la lista) | ✓ unitaria |
| Contraste del foco | Dado el foco de la tarjeta, cuando se mide frente al fondo, entonces ≥ 3:1 | Matriz O5 (1.7): mínimo 12.98:1 en temas predefinidos | Parcial: el contraste de la casilla y su anillo no se midió por separado |
| Enmienda de la spec 082 | Dado el contrato de tarjetas, cuando se lee la spec, entonces remite a la posición nueva | `specs/082-cajon-pedido-vistas/spec.md` (enmienda) | ✓ documental |

## Pruebas y evidencia

**En la rama (worktree `../14-tarjetas-reutilizables`, 2026-12-23):**
- `pnpm typecheck`: OK (salida 0).
- `pnpm lint`: OK (salida 0).
- `pnpm exec vitest run tests/unit/casilla-seleccion.test.ts tests/unit/pedidos-envios-tanda1-ui.test.ts tests/unit/contraste-temas.test.ts tests/unit/tarjeta-lista.test.ts`: 4 archivos, 77/77.
- `node --check scripts/aux-pedidos-cajones.mjs scripts/e2e-envios.mjs`: OK.

**En copia combinada (evidencia local ignorada `docs/evidencia/issue-14-fase-1-8/informe.md`; no versionada):**
- Copia de `41700c8` con los 12 archivos de esta rama superpuestos y el parche de fechas de `test/14-fechas-envios` (`90a2a0b`). **El parche de fechas no está en esta rama.** Por eso `e2e-envios.mjs` de esta rama no incluye la lógica de fechas civiles.
- Typecheck y lint OK. Vitest completo: 249 archivos, 2720/2720.
- `e2e-envios`: OK, 23 capturas. `e2e-pedidos`: OK, 171/171 checks.
- Matriz O5 de 48 PNG y temas alternos de 72 PNG.
- Casillas: 24 combinaciones (4 superficies × 320, 390 y 1440 px × normal y chico), 365 comprobaciones OK, 0 fallos.
- Índice local: 168 referencias relativas, 0 rotas.
- El comentario de `e2e-envios.mjs` se corrigió después de esa ejecución. Es solo comentario, sin cambio de lógica.

## Límites

- Mediciones en Chromium headless local, sin Safari ni Firefox.
- Sin revisión humana exhaustiva registrada. No se declara conformidad WCAG.
- Tema propio y marca personalizada no medidos.
- Sin impresión física. Datos de demo y de QA sintéticos.
- No se ejecutaron CI completa, build Docker ni suites de promociones.
- Revisión humana independiente no registrada. Integrada en `2731e23`; la verificación final de la integración está en `docs/evaluacion/issue-14-fase-1.md`.

## Cierre

Cambios reales frente al plan: la casilla de tarjeta se mueve arriba a la izquierda con área compartida de 44 px y marca de 22 px; las filas y tablas no cambian; se añade la enmienda de la spec 082 y el comentario de `e2e-envios.mjs` queda al día con el zoom. Comandos y evidencia, arriba. Límites, arriba. Orden de integración: `test/14-fechas-envios` (`e8aa565`) y luego este commit (`2731e23`). SHA integrado: `2731e23`.

## Nota posterior (2026-12-23, tanda 1)

La posición **arriba a la izquierda** definida aquí para las casillas de tarjeta se sustituyó después, en las superficies de Envíos, Inventario, catálogo y cajón de pedido, por la **esquina superior derecha** de `refactor/14-seleccion-esquina` (integrada en `63ef39e`; ver [ficha de selección derecha](seleccion-esquina.md)). Se conservan el área efectiva de 44 × 44 px, la casilla de 22 px, la marca transitoria y el foco visible. Esta nota no reescribe el contrato histórico de la rama 1.8.
