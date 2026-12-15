# Clientes y demos

Una instancia = un negocio. Para **probar** no hacen falta dos bases ni dos
procesos: hay dos demos conmutables y un reset.

## Comandos

```bash
# Demo completa de la ferretería (14 contactos, 8 entradas de KB, 5 categorías,
# 11 artículos, 30 movimientos, 7 pedidos ligados a los chats y Laboratorio)
pnpm seed --cliente ferreteria --reset

# La misma ferretería en Guayaquil, Ecuador (+593, moneda USD, precios y habla
# guayaquileña): 14 contactos, 8 entradas de KB, 5 categorías, 11 artículos,
# 30 movimientos, 7 pedidos y Laboratorio.
pnpm seed --cliente ferreteria-ec --reset

# Demo completa de la agencia de viajes de Ecuador (6 contactos, 13 entradas de KB,
# 5 categorías, 16 artículos, 26 movimientos, 4 pedidos y Laboratorio). Fija la moneda del negocio en USD y deja los contactos con
# prefijo +593.
pnpm seed --cliente agencia --reset

# Demo de ferretería sin reset (solo si la instancia está vacía)
pnpm seed

# Dejar la instancia vacía: borra contactos, conversaciones, mensajes,
# leads, citas, inventario, pedidos, Laboratorio, respuestas rápidas y KB.
# Conserva organización, dueño, marca, IA y pipeline.
pnpm db:reset

# Cargar un cliente REAL desde su Markdown (perfil + KB, sin contactos)
node scripts/cargar-cliente.mjs docs/clientes/agencia-viajes.md \
  --email dueno@negocio.com

# Cambiar entre Markdowns, respaldando el anterior
node scripts/cambiar-cliente.mjs --list
node scripts/cambiar-cliente.mjs agencia-viajes.md --email dueno@negocio.com
```

`pnpm seed --cliente ferreteria --reset`, `pnpm seed --cliente ferreteria-ec --reset` y `pnpm seed --cliente agencia --reset` **borran los datos de dominio** de la
organización y siembran la demo elegida. No borran la organización, el usuario,
la marca, la credencial de IA ni el pipeline. El agente toma el cambio en
≤5 minutos (TTL del perfil) o al reiniciar Nea.

## Archivos

| Archivo | Qué es |
|---|---|
| `agencia-viajes.md` | Cliente real (Comarca Travel). Donde faltan datos dice «un asesor te lo confirma». |
| `agencia-viajes-demo.md` | Demo de agencia ecuatoriana en Markdown (referencia; la demo completa se siembra con `pnpm seed --cliente agencia --reset`). Precios en USD. |
| `ferreteria-demo.md` | Demo de ferretería en Markdown (referencia; la demo completa se siembra con `pnpm seed --cliente ferreteria --reset`). |
| `.backups/` | Copias del cliente anterior antes de cada cambio con `cambiar-cliente.mjs`. |

## Inventario de la demo de agencia

`pnpm seed --cliente agencia --reset` también siembra un catálogo sintético de
**16 servicios y paquetes en USD** (precios de $28 a $1,930; centavos en
`priceMinor`), con la existencia como cupos: tours, traslados, hospedaje,
boletos, seguro de viaje y paquetes a Cancún, Los Cabos, Punta Cana, Orlando,
París y Madrid. Seis llevan IVA del 15 % y el resto no, para probar totales de
ambos tipos. Trae un artículo agotado (`TRAS-AER-GYE`) y varios bajo su mínimo
para las alertas. Incluye existencia inicial y dos ajustes en Movimientos, y
cuatro pedidos ligados a sus chats (borrador, confirmado, preparando y
cancelado). Son datos de demostración, no tarifas ni régimen tributario reales.

## Qué es demo y qué es cliente real

- **Demo**: datos inventados, para probar el comportamiento del agente. Se
  siembran con `pnpm seed --cliente ferreteria --reset` / `pnpm seed --cliente ferreteria-ec --reset` / `pnpm seed --cliente agencia --reset`.
  El botón «Cargar datos de demostración» de la bandeja vacía deja elegir entre las tres.
- **Cliente real**: `agencia-viajes.md` (o el Markdown de cada cliente) con sus
  datos reales. Se carga con `cargar-cliente.mjs`; no crea contactos ni
  conversaciones, solo perfil y conocimiento.
- **Producción**: una instancia (y una base) por cliente. No mezcles clientes
  reales en la misma organización.

## Diagrama

```text
┌──────────────────────────────┐
│ docs/clientes/<cliente>.md   │  ← cliente real (Markdown)
│ o pnpm seed --cliente <x>    │  ← demo conmutables
└──────────────┬───────────────┘
               │ cargar-cliente / seed
               ▼
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ CRM · Next.js :3200          │  HTTP  │ Nea · FastAPI :8000          │
│ Ajustes → IA / Marca         │◀──────▶│ turno + herramientas + LLM   │
│ Bandeja / Pipeline / Lab     │        │ (piensa por el CRM)          │
└──────────────┬───────────────┘        └──────────────┬───────────────┘
               │ SQL                                  │ SQL
               ▼                                      ▼
┌──────────────────────────────────────────────────────────────────────┐
│ PostgreSQL 16 · ferrychat-dev-postgres-1 :5432                      │
│                                                                      │
│  DB ferrychat                                                       │
│  ├─ public                                                          │
│  │  ├─ organization (marca FerryChat)                               │
│  │  ├─ agent_profile  (Martillito / Sofía)                          │
│  │  ├─ kb_entry      (ferretería / agencia)                         │
│  │  ├─ contact / conversation / message / lead                      │
│  │  └─ ...                                                          │
│  └─ nea                                                             │
│     └─ bot_conversation / bot_message / dispatch_inbox              │
└──────────────────────────────────────────────────────────────────────┘
```

## Qué viene por defecto

| Qué | ¿Por defecto? | Dónde se llena |
|---|---|---|
| Organización y primer dueño | No: primer registro | `/register` |
| Pipeline (5 etapas) | **Sí**, al registrarse | `on-signup.ts` |
| Perfil del agente | **Sí, vacío** | `/agent`, Markdown o seed |
| Knowledge base | **No: vacía** | `/agent`, Markdown o seed |
| Marca FerryChat | **Sí** | Ajustes → Marca |
| Proveedor de IA | **No** | Ajustes → IA |
| WhatsApp | **No** (o mock) | Ajustes → WhatsApp |
| Contactos y conversaciones | **No**: los crea el uso o el seed | Bandeja o `seed:*` |

## Formato del Markdown

- El bloque `<!-- perfil { ... } -->` es JSON: nombre del agente, tono, saludo,
  instrucciones, reglas de escalado y herramientas.
- Cada `##` es un bloque de conocimiento (máx. 8.000 caracteres).
- `## Preguntas frecuentes` usa `###` para cada pregunta (máx. 500 caracteres)
  y el texto siguiente es la respuesta (máx. 4.000).
- Lo que no esté aquí, el agente no lo puede afirmar.
