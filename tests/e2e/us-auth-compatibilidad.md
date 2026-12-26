# Acceso al actualizar Better Auth 1.6 → 1.7

Solo con Postgres desechable, secretos ficticios y URL de loopback. Sin `.env` de usuario ni servicios externos.

| Caso | Resultado esperado |
|---|---|
| En 1.6, registrar al propietario sobre 0054 y guardar una sesión válida. Migrar a 0055 y arrancar 1.7 con el mismo origen y secreto. | `GET /api/auth/get-session` con la misma cookie devuelve la misma sesión y organización; el login con la contraseña original funciona. La invitación de prueba anterior a 0055 conserva sus datos y obtiene fecha. |
| Aplicar todo el historial sobre una base vacía y arrancar 1.7. | El primer registro funciona y crea un propietario. Otro registro público da 403. Repetir el migrador no altera la fecha de las invitaciones ni el historial. |
| En Ajustes → Equipo, dar de alta a una persona y asignarle Vendedor. Probar su sesión. | Puede consultar pedidos, no puede crear miembros. La ruta de invitación del plugin sigue cerrada (404); esta actualización no ofrece invitaciones públicas. |
| Cambiar la contraseña desde una sesión y probar `scripts/reset-password.mjs` aplicando el SQL solo en la base de prueba. | En ambos casos la contraseña anterior se rechaza y la nueva permite volver a entrar. |
| En un proceso de desarrollo sin intentos previos, realizar diez logins inválidos y otro aunque la contraseña sea correcta. | El undécimo responde 429 según el límite de FerryChat por IP. |
| Ejecutar `pnpm e2e api-mcp --aislado`. | OAuth propio mantiene registro, autorización, intercambio, revocación y acceso al MCP. |
