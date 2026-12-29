# Hoja de diseño — Equipo (`/settings/team`)

> Proceso: leer [reglas.md](reglas.md), esta hoja y solo los archivos listados.

## Objetivo
Saber quién entra al negocio y qué puede hacer, y ajustarlo.

## 3 acciones principales
1. Añadir una persona con su perfil y entregar su contraseña temporal (propietario; Admin solo Vendedor o Bodega).
2. Abrir una persona y cambiar su perfil o sus excepciones.
3. Crear, ver o editar un perfil.

## Estados obligatorios
| Estado | Qué se ve / cómo se comporta |
|---|---|
| Normal | «N personas · N sin perfil» y una lista de un solo borde |
| Hover / Focus | Toda la fila; anillo de la app |
| Abierta | Fila marcada como en Pedidos |
| Cajón de persona | Cabecera con avatar, nombre y correo; selector Perfil; pestañas Permisos / Excepciones N / Menú N |
| Perfil sin guardar | Resumen, línea de menú, «Ver cambios», «Guardar» y «Cancelar» |
| Menú | Como la barra lateral; oculto en gris con X (`danger`) a la derecha; «Ajustes» plegado con «N de M» |
| Editando excepciones | Interruptores (`ui/switch.tsx`) por área; selector de perfil bloqueado; pie fijo con resumen, avisos, «Cancelar» y «Guardar excepciones» |
| Requisito ausente | Interruptor apagado y bloqueado con «Necesita «…»» |
| Salida con cambios | En el pie: «Seguir editando» / «Descartar» |
| Guardado | Aviso «Deshacer» (`ui/aviso-deshacer.tsx`) |
| Disabled | Botones mientras se guarda |
| Cargando | «Calculando permisos…», «Cargando actividad…» (sin skeleton) |
| Actividad | `actividad/linea-actividad` con el área Equipo fijada (spec 124): título «Actividad del equipo», línea de tiempo, filtros, rechazos agrupados, detalle en cajón |
| Vacío | Perfiles personalizados y actividad, con una línea |
| Sin resultados | En Permisos: «Sin resultados» y «Limpiar» |
| Error | Dentro del cajón o diálogo |

Sin gestión de permisos: solo la lista, sin pestañas ni cajón.

## Piezas compartidas (reutilizar, no copiar)
| Necesidad | Pieza en `components/settings/` |
|---|---|
| Cabecera del cajón / avatar | `cabecera-detalle`, `avatar-persona` |
| Consultar permisos | `explorador-permisos` |
| Cambiar permisos con interruptores | `editor-permisos` |
| Menú que verá | `vista-menu` |
| Pie de guardado | `pie-guardado` |
| Cambios sin guardar | `proteccion-cambios` |
| Deshacer | `deshacer` (usa `ui/aviso-deshacer`) |

## Tema, densidad y móvil
Solo tokens (Bodega usa `--marca-cian` suave). Comportamiento del cajón y diálogos según las reglas.

## Archivos que toca
- `src/components/settings/team-client.tsx` — lista, pestañas y cajón abierto
- `src/components/settings/{persona-panel,perfil-panel}.tsx` — contenedores finos; `{persona-excepciones,perfil-edicion}.tsx` — su guardado
- `src/components/settings/{perfil-nuevo,alta-persona,dialogo-equipo}.tsx` — creación
- `src/components/settings/team-permisos-client.tsx` — aviso, Perfiles y Actividad
- `src/components/actividad/linea-actividad.tsx` — pestaña Actividad y `/settings/activity`
- `src/lib/equipo-vista.ts` — textos, permisos previstos y menú de la persona

## Cómo se verifica
`pnpm typecheck && pnpm lint && pnpm test` y `tests/e2e/us-configuracion-equipo.md`.
