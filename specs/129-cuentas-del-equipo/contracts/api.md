# API interna (no es contrato público; `/api/bot/*` y `/api/v1` no cambian de forma)

| Ruta | Respuesta |
|---|---|
| `GET /api/settings/team/:id` | `{ cobrosPendientes }` |
| `DELETE /api/settings/team/:id` `{ cobrosVistos, nuevoResponsableId }` | `{ cobrosTraspasados }`; 409 `cobros_pendientes` con `details.cobrosPendientes`; 422 `responsable_invalido` |
| `POST /api/settings/team/:id/contrasena` | `{ contrasena }`, `Cache-Control: no-store` |

`POST /api/settings/team` añade `reactivada: { nombre }` cuando el correo era de alguien retirado;
quien no es Propietario recibe 403 `solo_propietario`. De `/api/auth/*` solo responden las cinco rutas
del spec.

Si hay otro cambio de contraseña atascado: 503 `ocupado` al restablecer y 503 `PASSWORD_BUSY` en
`change-password`. `change-password` sin las dos contraseñas: 400 `INVALID_BODY`.

Errores comunes: 403 `forbidden` (no Propietario u otro origen), 404 `not_found`, 409 `auto_cambio` u `owner_protegido`.

Con cambio pendiente: la API interna responde 403 `password_change_required`; una llave o token de la
persona deja de resolver (401 `invalid_key`) hasta que cambie la contraseña.
