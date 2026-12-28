# Plan

## Constitution Check

Secretos (I): la contraseña solo existe en claro en la respuesta `no-store`; nunca en logs, Actividad
ni URL. Organización (III): todo con `scoped()`. Soberanía (II): sin dependencias nuevas. Specs y
verificación en vivo (VI, IX): este ciclo y `scripts/e2e-cuentas.mjs`.

## Datos (`0058`, aditiva)

- `user.must_change_password boolean not null default false`.
- `removed_member(member_id pk, organization_id, user_id, removed_at)`: nombrar a quien ya no está y
  reconocer una cuenta retirada.

## Decisiones

- Retirar borra la credencial (`account`), no el `user`: iniciar sesión falla igual que con una
  contraseña mala, sin ganchos nuevos.
- La obligación de cambio se corta en `sesionDeCabeceras`, en los ganchos de Better Auth y en la
  búsqueda de llaves y tokens.
- Concurrencia: candado de gestión, membresía `for update` y asignación de cobro `for share`.
