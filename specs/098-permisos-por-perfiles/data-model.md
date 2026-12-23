# Modelo de datos 098

Implementado en `src/lib/db/schema.ts` con las migraciones generadas `0045_miembro_organizacion_unico` y `0046_permisos_por_perfiles` (dos, porque en una sola drizzle-kit creaba el índice único de `member` después de las FK que lo usan). La tanda 3A ya escribe y lee estas tablas desde `src/server/permisos/` (migración 2.1.4, gestión owner-only y auditoría); ninguna ruta de negocio las consulta todavía. Todas llevan `organization_id` NOT NULL.

| Entidad | Campos principales | Reglas |
|---|---|---|
| `permission_profile` | id, nombre, origen (`personalizado`, `migracion`) | Nombre único por organización; predefinidos y Propietario no son filas |
| `permission_profile_grant` | perfil, clave, alcance | Único por perfil y clave; `check` de alcance `todos`; protegidos rechazados por validación en código |
| `member_profile` | membresía, predefinido o perfil, motivo, versión | Una por membresía; FK compuestas impiden cruzar organizaciones; perfil en uso no se borra |
| `member_permission_exception` | membresía, clave, efecto (`permitir`, `denegar`) | Heredar = sin fila |
| `permission_review` | fecha de migración y confirmación, actor | Una por organización |
| `authorization_audit` | ver [auditoría](../../docs/contratos/permisos/auditoria.md#forma-del-registro) | Índice por organización y fecha; escritura atómica y consulta owner-only implementadas en 2.1.4/2.1.9 parcial |

- El catálogo de permisos vive en código; una clave guardada que no exista no concede nada.
- `member` solo gana el índice único `(organization_id, id)`; ninguna columna de Better Auth cambia.
- Los predefinidos se derivan del código (`src/lib/permisos/perfiles.ts`); no se siembran.
