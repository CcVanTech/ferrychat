# 129 — Quitar del equipo y contraseñas

Carril completo: toca autenticación, permisos y datos (migración `0058`).

## Problema

No se puede sacar a alguien del equipo ni darle una contraseña nueva sin entrar al contenedor.

## Comportamiento

### Quitar del equipo (Ajustes → Equipo → persona)

- Solo el Propietario, comprobado en el servidor. Nunca a sí mismo ni a otro Propietario.
- No borra la cuenta: historial, ventas, mensajes, abonos y Actividad siguen diciendo su nombre.
- En una sola transacción pierde la membresía (con su perfil y excepciones), su credencial,
  todas sus sesiones, sus llaves de API y sus apps conectadas.
- Si es responsable de cobros pendientes, el diálogo dice cuántos y obliga a elegir relevo.
  Si el número cambió entre abrir y confirmar, no se aplica nada y se vuelve a preguntar.
- «Volver a añadir» es el alta normal con el mismo correo: misma persona, contraseña nueva,
  sin perfiles, excepciones ni llaves de antes.
- Una cuenta retirada no puede entrar; no crea un negocio ni reabre el primer registro.

### Restablecer contraseña

- Solo el Propietario; no para sí mismo ni para otro Propietario.
- El servidor genera una temporal (16 caracteres, `crypto.randomInt`), la enseña una vez y cierra
  las sesiones de la persona.
- Hasta que cree la suya, el servidor solo le deja cambiar la contraseña o salir: páginas, API
  interna, SSE, `/api/auth/*`, llaves de API y apps conectadas quedan bloqueados.

### Mi cuenta → Contraseña

- Actual y nueva dos veces (8 a 128, distinta de la actual). Cierra las otras sesiones y conserva
  la actual. Mismo límite que el inicio de sesión: 10 intentos por 10 minutos.

## Criterios de aceptación

Guion `tests/e2e/us-cuentas.md` y `tests/unit/cuentas-equipo-postgres.test.ts`.

## Decidido no hacer

- No se obliga a cambiar la contraseña del alta inicial.
- Restablecer no revoca llaves ni apps: quedan suspendidas hasta que cambie la contraseña.
- No hay lista de personas retiradas ni recuperación por correo.
