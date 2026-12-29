# 110 — Modelo de datos

## Tabla nueva `agent_module`

| Columna | Tipo | Notas |
|---|---|---|
| `organization_id` | text PK, FK `organization(id)` cascade | Una fila por negocio; sin fila ⇒ sin módulo |
| `commercial_enabled` | boolean NOT NULL default false | Solo la escribe el operador (CLI local) |
| `commercial_enabled_at` | timestamp nullable | Marca de la habilitación local |
| `activated` | boolean NOT NULL default false | La activa el propietario en Ajustes |
| `activated_at` | timestamp nullable | Marca de activación |
| `activated_by_user_id` | text FK `user(id)` set null | Responsable que activó |
| `created_at` / `updated_at` | timestamp NOT NULL default now | |

Restricción: `CHECK (NOT activated OR commercial_enabled)` — no se puede activar lo que el operador no habilitó.

## Migración `0047_agente_ia_modulo`

- `CREATE TABLE` + FK + CHECK, generada por `drizzle-kit generate` desde `src/lib/db/schema.ts`.
- Backfill idempotente añadido en la misma migración:
  ```sql
  INSERT INTO agent_module (organization_id, commercial_enabled, commercial_enabled_at,
                            activated, activated_at, created_at, updated_at)
  SELECT organization_id, true, now(), true, now(), now(), now()
  FROM agent_profile WHERE enabled = true
  ON CONFLICT (organization_id) DO NOTHING;
  ```
  Consecuencia: una instalación que ya tenía respuestas automáticas encendidas conserva el módulo activado y no se desconecta; las que tenían `enabled=false` o no tenían perfil no reciben fila. `agent_profile.enabled` no se modifica.
- Reversión: borrar la rama (la tabla nueva queda vacía en instalaciones que no la usen); no hay cambios destructivos sobre tablas existentes.

## Policy derivada (no almacenada)

`estadoModuloAgente` se evalúa en cada petición con `AGENTE_IA` + fila `agent_module` + `agent_profile.enabled` (solo compatibilidad en ausencia):

- `off` ⇒ `deshabilitado` siempre.
- `on` ⇒ `deshabilitado` sin `commercial_enabled`; `habilitado_sin_activar` con comercial y sin activar; `activado` con ambas.
- ausente ⇒ `activado` si `commercial_enabled && activated` o `agent_profile.enabled=true`; en otro caso `deshabilitado` (sin flujo de activación nuevo).
