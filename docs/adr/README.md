# Architecture Decision Records (ADR)

Decisiones de arquitectura difíciles de revertir, una por archivo
`NNNN-titulo-corto.md`, con el formato de [`template.md`](template.md).
Un ADR aceptado no se edita: se reemplaza con otro que lo referencie.

Los dos ADR históricos del proyecto viven en `docs/` y conservan su nombre:
[ADR-001](../adr-001-canales-opcionales.md) y
[ADR-002](../adr-002-conectores-de-agenda.md). La numeración de este directorio
continúa a partir de ellos (0003 en adelante) para no repetir números.

| ADR | Estado | Título |
|---|---|---|
| [0003](0003-fotos-de-articulo-en-media-asset.md) | Propuesto | Las fotos de artículo viven en `media_asset` y el almacén de medios |
| [0004](0004-arbol-de-familias.md) | Propuesto | Árbol de familias de inventario y mutaciones por organización |
| [0005](0005-autorizacion-por-perfiles.md) | Propuesto | Autorización por perfiles propia, con la identidad detrás de un puerto |
| [0006](0006-habilitacion-local-agente-ia.md) | Propuesto | Habilitación local del módulo de agente de IA en tres niveles |
| [0007](0007-fotografia-financiera.md) | Propuesto | Fotografía financiera por confirmación y precedencia del descuento |
| [0010](0010-registro-tecnico-propio.md) | Propuesto | Registro técnico: módulo propio frente a pino |
| [0012](0012-confirmacion-humana-mcp.md) | Aceptado | Confirmación humana fuera de banda para lo sensible del MCP |
| [0014](0014-credenciales-por-canal.md) | Aceptado | Una credencial, un canal: MCP o API v1 |
| [0015](0015-proxy-de-ia-sin-redirecciones.md) | Propuesto | El proxy de IA no sigue redirecciones |
| [0016](0016-delegacion-por-operacion.md) | Propuesto | Delegar por operación, con permiso propio de delegación |
