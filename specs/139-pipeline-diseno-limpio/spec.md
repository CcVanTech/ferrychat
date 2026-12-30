# 139 — Pipeline: tablero con diseño limpio

**Carril ligero.** Rediseño visual del tablero del Pipeline (variante «limpia»
de la maqueta de auditoría UI 3.0) sin tocar el modelo de datos ni ningún
contrato publicado. Usa el color por etapa de la 138.

- **Superficie:** el área del Pipeline va sobre blanco (`--bg-raised`) en tema
  claro y sobre el hueco oscuro (`--bg-subtle`) en tema oscuro. La cabecera y
  la barra de herramientas comparten ese fondo, sin líneas divisorias.
- **Columnas:** sin franja superior de color ni iconos de ganada/perdida. Cada
  columna se tiñe con su tono al 9 % sobre `--bg-raised`, radio 16 px, relleno
  de 14 px, entre 280 y 360 px de ancho y 22 px de aire entre columnas. El título va a 15 px en negrita con
  la tinta del tono (`neutral` → `--text-2`). El tablero respira más: 14/24/30
  px en escritorio y 10/16/24 px en móvil.
- **Contador circular:** 28 px, fondo blanco (`--on-color-claro`), borde
  sutil al 38 % del tono y número de 12.5 px en una tinta con contraste
  ≥ 4.5:1 sobre blanco en ambos temas (claro: `--accent-text`,
  `--success-text`, `--warning-text`, `--danger-text`, `--text-2`; oscuro:
  `--accent`, `--success-soft`, `--warning-soft`, `--danger-soft`,
  `--border-strong`). Conserva `data-contador-etapa`; con filtros muestra el
  número filtrado y deja «N de M tratos» en `title` y `aria-label`.
- **Tarjetas:** fondo `--bg-raised`, borde `--border`, radio 12 px, relleno
  13×14 px y sombra suave. Avatar de 28 px, nombre a 13.5 px en negrita,
  prioridad como punto (Alta ámbar; Media tenue; Baja gris) con su nombre en
  `aria-label` y `title` (el chip `PriorityBadge` sale de la tarjeta y sigue en
  el cajón y Contactos). El botón de conversación es discreto (32 px) y solo
  aparece si hay conversación. Debajo, una línea de actividad con reloj de
  12 px, texto y hora/fecha en una sola línea recortada a 11.5 px en
  `--text-3`. Pie con «Debe …» a la izquierda y monto a 14 px extrabold
  tabular a la derecha; sin monto, la píldora «+ monto» existente. Se
  conservan «Movido ahora», el estado de arrastre, el clic que abre el cajón y
  el diálogo de monto.
- **Sin cambios funcionales:** aviso «N tratos nuevos ↑», scroll interno,
  «Cargar más»/«Reintentar», «Fin de la columna», `StageFooter` (totales, sin
  monto, otra moneda, ocultos), estados de carga/error/vacío, `data-columna`,
  `data-cuerpo-columna`, DnD y su anillo de arrastre, filtros, orden,
  búsqueda, «Nuevo trato» y «Gestionar etapas».

**Puerta constitucional:** sin migración, sin cambios en `/api/bot/*`, el
despacho ni la API v1; solo tokens del tema y `color-mix` (sin hex ni rgb
sueltos); claro y oscuro verificados por tokens.

**Verificación:** `tests/unit/pipeline-estilo.test.ts` (mapeo tono → clases,
contador accesible y estructura del tablero), `tests/unit/pipeline-colores.test.ts`,
`tests/unit/pipeline-tablero.test.ts` y el guion en vivo
[`tests/e2e/us-pipeline-filtros-nuevo-trato.md`](../../tests/e2e/us-pipeline-filtros-nuevo-trato.md).
