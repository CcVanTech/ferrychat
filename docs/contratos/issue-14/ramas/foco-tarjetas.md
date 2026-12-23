# Rama: `fix/14-foco-tarjetas` · Foco visible en tarjetas de lista

- **Estado:** integrado en `feat/issue-14-tanda-1` con el merge `2731e23` (`git merge --no-ff` de `8734405`, que incluye el commit de foco `41700c8`), sin fusión separada del foco · 2026-12-23. Antes, la matriz real de O5 se ejecutó en copia combinada, no integrada; la verificación final de la integración está en `2731e23` y no repite la matriz visual. Sin push ni PR. Responsable: agente de implementación. Base `6ac14f3b7074026656be82d0f23327332b8bca41`.
- **Issue #14, operación v1, O3 (1.7).** El anexo y la plantilla se consultaron en el checkout original: no están versionados en la base. Carril VI: corrección visual de un indicador existente, exenta de spec separada; no añade comportamiento funcional.
- **Antes → después:** `outline` de `--accent-soft`, 2 px sin separación → `outline` de `--text`, 2 px a 2 px del borde, con un separador opaco de `--bg`. Se conserva la sombra de cada estado. Se añade holgura de pintura al área desplazable de las vistas interactivas de lista y tarjetas, no a Tabla ni a Movimientos; Envíos ya tiene holgura propia.
- **Fuera de alcance:** otros usos de `--accent-soft` y cualquier cambio global, tablas, semántica o lógica de selección, Fase 2.
- **Datos/contratos:** sin migración ni cambios de API, permisos o eventos. Reversión: retirar el ajuste local de CSS y el margen de pintura del listado.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado |
|---|---|---|---|
| O3 · Contraste (1.4.11) | En reposo, selección y hover, el indicador de foco alcanza 3:1 | Estilos computados y luminancia relativa sRGB; regresión en Vitest | 560/560 comparaciones finales contra separador y entorno neutro |
| O3 · Teclado y recorte (2.4.7, 2.4.11) | Tab/Mayús+Tab en filas, tarjetas y controles de Envíos; el foco no queda oculto ni se confunde con selección | Chromium aislado, 390 y 1280 px, claro y oscuro | Maqueta conforme. Con app viva en la copia combinada (2026-12-23): foco alcanzado con Tab real en la matriz O5 de Pedidos, Envíos e Inventario a 1440 y 390 px, y foco móvil de Envíos a 390/360/320 px (E2E `envios`) |

## Alcance y línea base

`c0fafbb` es ancestro de la base; no hay diferencias entre ambos en `src/` ni `tailwind.config.ts`. En `c0fafbb` el foco era `outline: 2px solid var(--accent-soft)` con offset `0`, tanto en la tarjeta enfocada como al enfocar un descendiente. El fondo normal es `bg-card`, alias de `--bg`; el hover cambia borde y sombra, **no** el relleno. La selección cambia el relleno a `--accent-tint`, usa `--accent` para el borde y conserva su anillo interior al hacer hover.

`--accent-soft` también pinta la cuadrícula del chat y se expone como `brand.soft` en Tailwind: `git grep -l brand-soft -- src` devolvió 47 archivos, con usos de fondo, borde o anillo en acceso, menú, bandeja, agenda, inventario, formularios y ajustes, además del mapeo de monogramas. La marca SSR, la vista previa de Ajustes → Marca y la paleta aislada de navegación también lo alimentan. No se cambia su definición ni ninguno de esos consumidores. La clase `.tarjeta-lista` solo se usa en la vista compartida (Pedidos Lista; Inventario Lista/Tarjetas) y en las tarjetas de Envíos. Pedidos no tiene rejilla de tarjetas en esta base.

## Medición

Contraste `(LMayor + 0,05) / (LMenor + 0,05)`, con canales sRGB linealizados (umbral `0.04045`); se compararon los valores del navegador sin redondearlos para decidir. Se probaron 10 paletas (8 predefinidas y 2 propias válidas) × 14 marcas (5 presets y 9 personalizadas, incluyendo `#000000` y `#ffffff`) × 4 estados (normal, hover, selección, selección + hover), con foco en cada estado. La tabla muestra la marca predeterminada y el par de tokens indicado. «Entorno» es el fondo neutro de la lista, no la sombra de hover; el JSON local conserva además el borde y todos los estados por separado.

| Tema | Base vs. entorno y fondo normal/hover | Base vs. relleno selección ± hover | Candidato `--accent` vs. entorno | Final `--text` vs. separador `--bg` y entorno |
|---|---:|---:|---:|---:|
| Menta | 1.30497037921276 | 1.1532552860926304 | 5.306316889383467 | 17.648917949800747 |
| Noche | 1.5311380170210906 | 1.197183433340779 | 3.0321571257043263 | 14.023598407267189 |
| Vocero | 1.30497037921276 | 1.1532552860926304 | 5.306316889383467 | 17.82463858119612 |
| Vocero oscuro | 1.4357877752233141 | 1.197183433340779 | 2.843332270014798 | 12.980118528604347 |
| Papel | 1.2836915361775516 | 1.1532552860926304 | 5.219792102320957 | 16.101889653796064 |
| Carbón | 1.641279300680719 | 1.197183433340779 | 3.250273111572479 | 14.707004781805455 |
| Medianoche | 1.7030501208253428 | 1.197183433340779 | 3.372599662399374 | 15.306245594817685 |
| Alto contraste | 1.30497037921276 | 1.1532552860926304 | 5.306316889383467 | 21 |
| Propio claro (`#969696` / `#000000`) | 2.2666048401403422 | 1.1532552860926304 | 1.7939763620627718 | 7.0997462813977235 |
| Propio oscuro (`#595959` / `#ffffff`) | 1.5001655710062431 | 1.197183433340779 | 1.3200736695636368 | 7.004729208035935 |

- **Base:** por debajo de 3 en 528/560 contra el entorno y 544/560 contra el relleno. Ejemplo de por qué el hover no basta: Menta cambia de `1.5488257754336057` a `4.066235505348842` contra su borde, pero sigue en `1.30497037921276` contra el entorno.
- **Anillo de marca:** se evaluó `--accent` como anillo exterior de 2 px separado 2 px. Falla frente al entorno en 96/560 casos (incluye `2.843332270014798` en Vocero oscuro con la marca predeterminada y `1.1084201440404584` en el tema propio claro con `#ffee88`). Cuando el borde ya es de marca el mismo par da 1:1; el color de marca no se calibra contra todos los fondos de Apariencia.
- **Dos tonos locales:** el separador opaco evita que el contraste del indicador dependa del borde o del tinte personalizable. Mínimo medido contra el separador y el entorno neutro: `7.004729208035935`; contra el relleno de tarjeta (no adyacente tras separar), `5.416217823380318`. El tema propio ya exige ≥ 7:1 entre sus tokens `--text` y `--bg`; ese par no se modifica con la marca. El `outline` se conserva en la prueba de colores forzados del navegador aun cuando se elimina `box-shadow`.

## Evidencia sintética y pendientes

- Evidencia local no versionada: `docs/evidencia/14-foco-tarjetas/` (`medir.mjs`, `base.json`, `final.json`, 48 PNG marcados como sintéticos). Chrome `159.0.8154.113` en contexto Playwright aislado, sin solicitudes de la página: HTML de prueba con geometría representativa, Tailwind real compilado, `globals.css` de `c0fafbb`/del worktree y variables reales SSR de Marca/Apariencia. No se arrancó la app ni se usaron BD o seeds.
- Tab/Mayús+Tab, caja accesible del control mediante snapshot, activación con Espacio de la casilla nativa de prueba, foco desde casilla y acciones de Envíos, selector activo bajo el puntero, coexistencia de sombras y recorte en primer/último elemento; dos anchos y ambos temas base. En Pedidos e Inventario la primera tarjeta tocaba el recorte superior e izquierdo en la maqueta de base (0 px); tras el ajuste se midieron 4 px. La barra de lote y los controles representan la geometría, **no** la implementación real de selección, menús o retorno de foco.
- Estado previo (superado por el bullet siguiente): repetir la matriz de **48 combinaciones reales** de O5 a dos anchos (3 pantallas × 2 anchos × 2 temas × 4 estados) con teclado y selección, revisar casillas y barra de lote real de Envíos, extremos de scroll, cajón y retorno de foco, y hacer comprobaciones visuales adicionales en los temas alternos y con marca propia. Las capturas anteriores al código medido no se reutilizaron. No se hizo Lighthouse ni se declara conformidad WCAG de las pantallas.

## Cierre

`pnpm install --offline --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (249 archivos, 2718 pruebas), Vitest focalizado (34), `git diff --check` y `node docs/evidencia/14-foco-tarjetas/medir.mjs base|final` conformes. Build y E2E de la app no ejecutados en este alcance. Ejecución posterior (2026-12-23, copia combinada no integrada, ref:ses_d5ce44703ffet0llgHFg1Gk7yn): matriz real de **48 PNG** de O5 y **72** de temas alternos con foco y selección, con índice HTML local; `e2e-envios` en verde con foco móvil y barra de lote. El build no consta en ese informe. Límites: no hay revisión humana registrada (la aceptación visual de 1.5 es provisional del usuario); tema propio y marca personalizada no capturados; no se declara conformidad WCAG; la captura `seleccionada` de Pedidos a 390 px es el cajón, y en Inventario se capturó con selección múltiple. SHA integrado: `2731e23`. Sin push ni PR.
