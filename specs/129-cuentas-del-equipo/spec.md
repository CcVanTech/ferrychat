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
  Al elegir relevo pasan también sus pedidos saldados no cancelados. Si no tiene cobros
  pendientes no se pide relevo y sus pedidos quedan **sin responsable**: si luego se anula un
  abono, esa deuda aparece sin responsable y hay que asignarla a mano.
- «Volver a añadir» es el alta normal con el mismo correo, **solo para el Propietario** (a otra
  persona con permiso de alta se le pide acudir a él): misma persona, **mismo nombre** aunque se
  escriba otro, contraseña nueva, sin perfiles, excepciones ni llaves de antes.
- Una cuenta retirada no puede entrar; no crea un negocio ni reabre el primer registro.

### Cuentas nuevas

Toda alta desde Ajustes → Equipo, también la reactivación, entra con la contraseña que puso quien
la creó y tiene que cambiarla antes de hacer nada (mismo bloqueo que tras restablecer). El diálogo
de alta lo dice.

### Restablecer contraseña

- Solo el Propietario; no para sí mismo ni para otro Propietario.
- El servidor genera una temporal (16 caracteres, `crypto.randomInt`), la enseña una vez y cierra
  las sesiones de la persona.
- Hasta que cree la suya, el servidor solo le deja cambiar la contraseña o salir: páginas, API
  interna, SSE, llaves de API y apps conectadas quedan bloqueados, sin gastar sus códigos ni
  tokens de refresco: vuelven a servir cuando crea la suya.

### Mi cuenta → Contraseña

- Actual y nueva dos veces (8 a 128, distinta de la actual). Cierra las otras sesiones y conserva
  la actual. Mismo límite que el inicio de sesión: 10 intentos por 10 minutos. «Distinta» se
  compara en NFKC, como se cifra.
- Cambios y restablecimientos van de uno en uno, para que un cambio en vuelo no pise un
  restablecimiento. Quien espera más de 10 s recibe 503 sin haber hecho nada, y restablecer no
  espera un candado de la base más de 5 s. Los demás POST no hacen fila. Límite: el turno vive en el proceso de la app; el script
  `restablecer-contrasena` del contenedor es otro proceso y no lo respeta.

### Rutas de Better Auth

Solo existen `sign-in/email`, `sign-up/email`, `sign-out`, `get-session` y `change-password`; el
resto responde 404. Una sesión sin membresía (p. ej. un inicio en vuelo al quitar a alguien) solo
puede mirarse y salir.

## Criterios de aceptación

Guion `tests/e2e/us-cuentas.md` y `tests/unit/cuentas-equipo-postgres.test.ts`.

## Decidido no hacer

- No se obliga a cambiar la contraseña al primer registro del Propietario ni a las cuentas que ya
  existían.
- Restablecer no revoca llaves ni apps: quedan suspendidas hasta que cambie la contraseña.
- No hay lista de personas retiradas ni recuperación por correo.
