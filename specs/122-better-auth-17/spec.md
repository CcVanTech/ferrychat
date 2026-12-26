# 122 — Compatibilidad de datos con Better Auth 1.7

**Carril:** ciclo completo (modelo de datos). **Base:** `1f097c5f`. La actualización del adaptador Drizzle rechaza el esquema actual porque el plugin de organización exige `invitation.createdAt`; eso bloquea incluso el registro y el inicio de sesión por correo.

## Entrega y criterios

1. La migración aditiva `0055` incorpora `invitation.created_at`, obligatoria y con hora de la base como valor predeterminado. En una base 0054 poblada, las invitaciones existentes conservan todos sus campos anteriores; el valor inicial de la fecha es el de la migración, no la fecha histórica de envío.
2. Una base vacía y una base 0054 actualizan al arrancar sin pasos manuales. Volver a correr el migrador no reescribe los datos.
3. Se conservan el primer registro, el cierre posterior, las contraseñas y las sesiones existentes válidas. El propietario puede dar de alta a miembros; la política de perfiles sigue vigente y la superficie `/api/auth/organization/*` sigue cerrada.
4. El OAuth propio de la API no cambia y su recorrido sigue pasando. No se habilita un flujo de invitaciones, OAuth ni extensiones de Better Auth que no estén ya habilitados.

**Fuera de alcance:** otras columnas o tablas, cambios de contrato, invalidación deliberada de sesiones, roles o permisos nuevos. Si 1.7 exige cualquiera de ellos, se detiene el cambio.
