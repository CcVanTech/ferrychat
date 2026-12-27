# 126 — Ecuador y dólar en una instalación nueva

**Qué cambia**: solo los valores de partida. Todo se sigue configurando y nada
que un negocio tenga guardado cambia.

| Valor | Antes | Ahora |
|---|---|---|
| Zona horaria sin fila guardada | `America/Mexico_City` | `America/Guayaquil` |
| Moneda | USD, con respaldos sueltos a MXN | USD |
| Fechas y días | `es-MX` | `es-EC` |
| Números e importes | `es-MX` (`1,234.50`) | igual, decidido en un solo sitio (`src/lib/region.ts`) |
| Idioma de plantilla nueva | `es_MX` | `es` |
| Teléfono nacional en alta e importación | rechazado | `09…`/`0[2-7]…` se completan con 593 |

- Una organización sin zona guardada pasa a Guayaquil (deseado). La zona válida
  del navegador al registrarse tiene prioridad.
- Migración `0057`: solo cambia el `DEFAULT` de `calendar_settings.timezone`.
- Sin el 0 inicial no se adivina el país. Las identidades guardadas no se
  reescriben. México (`521` → `52`) no cambia.
- El IVA no se aplica ni se preselecciona.

**Pruebas**: `tests/unit/region-ecuador.test.ts`, `scripts/e2e-importar.mjs`.
