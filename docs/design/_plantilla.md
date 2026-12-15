# Hoja de diseño — <Pantalla>

> Proceso: leer esta hoja y solo los archivos listados en «Archivos que toca»; no reexplorar el repo.

## Objetivo
Una frase: qué decide o hace la persona aquí y qué debe poder lograr sin ayuda.

## 3 acciones principales
1. …
2. …
3. …

## Estados obligatorios
| Estado | Qué se ve / cómo se comporta |
|---|---|
| Normal | |
| Hover | |
| Focus (visible, teclado) | |
| Disabled | |
| Cargando (skeleton) | |
| Vacío (sin datos) | |
| Sin resultados (búsqueda/filtro) | |
| Error (red, validación, 409) | |

## Tema claro y oscuro
Solo tokens; revisar ambos temas (`:root` y `:root[data-theme="dark"]` en `globals.css`). Contraste de texto y de estado.

## Densidad y escala (062)
`--hueco` (8/12/16 px según densidad) y `--escala` (0.93/1/1.1, aplicada como `zoom`). Indicar qué espacios deben seguir `--hueco`.

## Móvil 375 px y textos largos
Sin scroll horizontal de página; áreas táctiles ≥ 44 px; nombres, teléfonos e importes largos truncan o parten sin romper el layout.

## Tokens reales usados
`bg-card`, `bg-background`, `text-foreground`, `text-text-2/3`, `border`, `ring-brand-soft`, `text-success-text`, `text-danger-text`… (solo los que existan).

## Archivos que toca
- `ruta` — para qué

## Cómo se verifica
Comandos (`pnpm typecheck`, `pnpm lint`, `pnpm test`) + recorrido manual de los estados de arriba en ambos temas y a 375 px.
