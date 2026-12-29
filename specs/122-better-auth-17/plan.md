# Plan — Better Auth 1.7

`src/lib/db/schema.ts` declara la columna `createdAt` de `invitation` como `timestamp("created_at").defaultNow().notNull()`. Drizzle genera y registra `0055`; PostgreSQL completa las filas existentes por el valor predeterminado. No hay cambios en las demás tablas. El registro transaccional de Drizzle hace reejecutable el migrador sin repetir el SQL ni recalcular fechas.

La [guía oficial](https://better-auth.com/docs/guides/1-7-upgrade-guide) aclara que `account.issuer` dejó de ser obligatorio en 1.7.3. No se usan equipos del plugin, almacenamiento secundario, joins de Better Auth, inicio de sesión social ni su proveedor OAuth. Las sesiones viven en Postgres y no se configura caché de sesión en cookie. No se cambian el secreto de sesión, los ajustes de origen ni las rutas. La verificación incluye una cookie expedida por 1.6 y releída por 1.7.

**Puerta constitucional:** no cambia el límite de organización ni entran servicios; la migración es aditiva y reejecutable; se verifican instalación y actualización con Postgres desechable, casos de acceso y gate de CI.
