# Reglas de diseño

**El diseño existente manda.** Reutilizar antes que crear. Cambiar un estilo, tamaño, color o patrón requiere aprobación del usuario.

## Necesidad → componente único

| Necesidad | Componente (`src/components/…`) | Ejemplo |
|---|---|---|
| Ver o ajustar algo existente | `lista/cajon-detalle.tsx` (`CajonDetalle`), nunca un panel propio | Pedidos, Equipo |
| Crear | `ui/dialogo-modal.tsx` (`DialogoModal`) centrado, con «Cancelar» y «Crear» | Equipo |
| Confirmar algo delicado | `ui/confirm-dialog.tsx` (`ConfirmDialog`), no `window.confirm` | Pedidos |
| Pestañas | `ui/pestanas.tsx` (`Pestanas`) | Contacto, Equipo |
| Sección plegable | `ui/seccion-plegable.tsx` (`SeccionPlegable`) | Equipo |
| Casilla | `ui/casilla.tsx` (`CasillaSeleccion`) | Inventario |
| Elegir operaciones por grupos | `ui/selector-operaciones.tsx` (`SelectorOperaciones`) | Consentimiento OAuth, llaves |
| Estado o etiqueta | `ui/chip.tsx`, `ui/badge.tsx` | Pedidos, Equipo |
| Vacío | `ui/empty-state.tsx` (`EmptyState`) | Plantillas |
| Carga | `ui/skeleton.tsx`, `lista/esqueletos.tsx` | Listas |
| Lista o tabla | `components/lista/` (`vista-conmutable`, `barra-listado`, `pie-paginacion`) | Pedidos, Inventario |
| Selector, botón, campo | `ui/select.tsx`, `ui/button.tsx`, `ui/input.tsx` | Toda la app |

`CajonDetalle`: desde 1024 px, tarjeta hermana del contenido, sin velo, con divisor; la lista sigue activa y la fila abierta se marca. De 640 a 1023 px, pegado a la derecha, con velo y máx. 420 px. Por debajo de 640 px, pantalla completa. Uno solo a la vez.

Diálogos: en teléfono, los de crear van a pantalla completa con desplazamiento interno. Los errores se ven dentro. No se cierran mientras guardan ni por accidente si mostrarían algo irrecuperable.

## Aspecto

- Solo tokens de `globals.css` (salvo marcas de terceros). Revisar claro y oscuro.
- Ámbar (`warning`) solo para advertencias; rojo (`danger`) para errores y destrucción.
- Un solo borde por lista (`divide-y rounded-lg border`): sin tarjeta dentro de tarjeta.
- Título de sección `text-base font-bold tracking-tight`; texto `text-sm`; secundario `text-xs text-muted-foreground`; encabezado de grupo `.kicker`.
- Menú de Configuración: icono de 14 px (trazo 1.8, color del rótulo) solo en el título de cada grupo; las subopciones van sin icono, alineadas con el texto del título.
- A 375 px: sin desplazamiento horizontal de página, áreas táctiles ≥ 44 px y textos largos que truncan o parten.
- Los componentes compartidos ya dan 44 px por debajo de 640 px (`max-sm:`); no lo repitas en cada pantalla. Deuda: enlaces de las tarjetas de Contactos, monto en las tarjetas de Pipeline, contadores y «Filtrar» de la Bandeja.

## Pasos

1. **Antes:** leer estas reglas y la hoja de la pantalla (`docs/design/`), y buscar cómo lo resuelve otra pantalla.
2. **Si cambia el diseño:** propuesta visual aprobada antes del código.
3. **Antes de entregar:** comparar cada estado (cerrado, abierto, detalle, error, vacío) con la referencia a 375, 800 y 1440 px, en claro y oscuro.

## Deuda conocida (no copiar; no arreglar sin encargo)

- `window.confirm`: llaves API, respuestas rápidas, apps OAuth, asistente de WhatsApp, notas de la Bandeja, Agente.
- `<details>` crudo: ajustes de IA, canales, llaves API y Plantillas; privacidad, consentimiento, importar contactos, datos fiscales, promociones, hilo y autorización OAuth.
- `checkbox` crudo: fuera de `CasillaSeleccion` quedan, entre otros, Contactos, filtros de inventario y Resultados.
- Diálogos modales propios (no usan `DialogoModal`) en Bandeja, Inventario, Citas, Pipeline, Contactos y atajos.
