# Contrato

## GET /api/settings/activity
Sesión de Propietario. Query: `cursor`, `limite` (1–100, 30), `persona` (id de usuario), `area` (`pedidos|inventario|contactos|pipeline|equipo|configuracion`), `periodo` (`todas|hoy|ayer|7d|mes|mes-pasado|personalizado`), `desde`, `hasta` (`AAAA-MM-DD`), `importantes=1`, `q` (≤ 80).

200: `{ eventos: [{ id, hora, area, quien, titulo, frase, permiso?, antes?, despues?, importante?, rechazado?, enlace? }], siguiente, personas?, areas? }` (`personas` y `areas` solo sin cursor). 403 sin permiso, 422 consulta o cursor inválidos.

Los rechazos seguidos de una persona (mismo día) se pintan en una fila; la página se alarga hasta 200 filas para no partir un grupo.

`GET /api/settings/team/permisos/auditoria` se retiró (nunca se publicó).

La constancia nueva está en `docs/contratos/permisos/auditoria.md`.
