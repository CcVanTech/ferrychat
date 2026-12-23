# Permisos por perfiles · Compatibilidad, migración y reversión

23/12/2026. Las migraciones `0045` y `0046` solo crean estructura (tablas vacías); **la asignación de usuarios no está escrita** (2.1.4). La clasificación de la tabla §2 existe como función pura probada (`src/lib/permisos/membresia.ts`). [Contrato](contrato-v1.md).

## 1. Principios

- Migración aditiva, idempotente y sin pasos manuales en el caso sin ambigüedad.
- Preservar la operación comercial habitual; no elevar; no mantener configuración sensible [A].
- `member.role` conserva su significado y no se reescribe.
- Los usuarios ya migrados o editados por el Propietario no se vuelven a tocar.
- Se migran personas, no sesiones ni llaves: su efecto cambia solo porque cambian los permisos de su persona.

## 2. Correspondencia de usuarios

| Estado actual en la organización de la instancia | Destino | Marca |
|---|---|---|
| `owner` único y claro | Propietario | [A] |
| Varios `owner` | Todos se conservan; aviso | D-2 |
| `admin` | Admin, sin alta delegada; marca y canales no están en el perfil | [P] |
| `member` | **Equipo (transitorio)**, perfil personalizado de migración | D-3 |
| Rol compuesto (`a,b`), vacío o desconocido | No se asigna, con motivo | D-4 |
| Varias filas de la persona, con un `owner` | La fila `owner` es Propietario; las demás no se asignan | D-2 |
| Varias filas sin `owner` y con roles distintos | No se asignan; no se elige por orden ni fecha | D-4 |
| Ningún `owner` exacto | No se asigna nada; revisión manual; nadie asciende | D-5 |
| Varias organizaciones (anomalía de integridad, no un caso de uso) | No se asigna nada ni se elige una; revisión manual | D-5 |
| Cuenta sin membresía | Sin acceso, como hoy | — |

**Equipo (transitorio)** [P]: lo de Vendedor más `inventario.existencias`. No incluye precios, IVA, catálogo, importaciones, exportaciones, resultados globales, anulación de abonos ni configuración. No es el Vendedor nuevo, que no toca existencias [A]. Si el negocio considera habituales los precios, exportar o los resultados, se concede con excepción explícita tras la revisión.

Consecuencia que debe aceptarse antes de publicar: los miembros **pierden** capacidades que hoy tienen (H2–H4 del contrato). Las notas de versión deben listarlas.

Aviso de revisión: el Propietario ve en la aplicación cuántas personas quedaron transitorias o sin asignar, con enlace para asignarlas. Persiste hasta que confirme; la confirmación se audita. Si la persona propietaria resultara afectada por ambigüedad, el diagnóstico (`pnpm doctor`) y el arranque lo informan sin datos personales.

## 3. Compatibilidad

| Consumidor | Efecto |
|---|---|
| Sesiones abiertas | Siguen válidas; los permisos cambian en la siguiente petición |
| Llaves y apps OAuth | Se conservan; pueden empezar a recibir 403 `insufficient_scope` si su persona perdió el permiso |
| API v1 | Misma forma; `v1/me` puede devolver menos capacidades. Revisar `openapi.json` y versionar si cambia algún código publicado |
| SSE | Mismos eventos; llegan filtrados y la conexión puede cerrarse. El cliente no debe reconectar en bucle ante 401/403 |
| `/api/bot/*`, despacho, webhooks | Sin cambios |
| Instalación nueva | El primer registro crea Propietario |
| Banderas apagadas | Igual que hoy: 404 |
| Alta de equipo | Exige perfil; sin él la cuenta queda sin asignar |

## 4. Reversión

La versión anterior **no conoce perfiles**: volver a ella es seguro para los datos, pero devuelve a todo `member` sus capacidades amplias, incluidas las de Bodega, Vendedor y sin asignar.

1. Antes de actualizar: copia de la base y anotar la versión de imagen.
2. Preferir corregir hacia delante.
3. Si hay que volver: revisar primero quién quedaría ampliado; retirar membresías o cerrar sesiones y revocar llaves y apps de quienes no deban tener ese acceso; después desplegar la imagen anterior.
4. No borrar tablas nuevas: al reactualizar se respetan las asignaciones. Las cuentas creadas durante la reversión quedan sin asignar.
5. Mantener `member.role` coherente mientras exista reversión: `owner` para Propietario, `admin` solo para Admin, `member` para todo lo demás, incluidos personalizados clonados de Admin.
6. Restaurar la copia solo si hay daño de datos: pierde lo ocurrido desde entonces.

## 5. Criterios de salida de la migración

Probado en Postgres aislado: instalación nueva; actualización con `owner`, `admin`, varios `member`, rol compuesto, desconocido, membresía doble, dos organizaciones y sin propietario; ejecución repetida y concurrente; ensayo de reversión a la imagen anterior y nueva actualización.
