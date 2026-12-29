# 097 — Fechas: entrada única y formato único

## Regla

1. **Toda entrada de fecha** se captura en orden año-mes-día (`AAAA-MM-DD`) con
   el componente `CampoFecha` (`src/components/ui/campo-fecha.tsx`): texto con
   máscara, validación de fecha real y de `min`/`max`, pegado, borrado a través
   de los guiones y botón de calendario que abre el selector nativo con
   `showPicker()`. Si el navegador no tiene `showPicker()`, el botón no se
   muestra y el campo de texto sigue funcionando. El `<input type="date">`
   oculto vive solo en ese archivo.
2. **Toda salida de fecha** usa el formateador único `src/lib/fechas.ts`:
   - `formatearFecha(valor, { zona, hoy })` → `22 dic` y `22 dic, 2027`.
     El año se omite cuando la fecha cae en el año en curso **en la zona del
     negocio** (`calendar_settings.timezone`, con `America/Mexico_City` por
     defecto). Día sin cero inicial; meses abreviados `ene…dic` (septiembre =
     `sep`).
   - `formatearFechaYHora(...)` une fecha y hora con ` · `
     (`22 dic, 2027 · 23:54`, `22 dic · 23:54`).
   - `formatearHora(...)` → `HH:mm` en 24 h.
   - Las palabras relativas que la UI ya usaba (`Hoy`, `Ayer`, `Mañana`) se
     conservan con la opción `relativa` en las pantallas que las tenían.
3. Las fechas civiles (`AAAA-MM-DD`, sin hora) se tratan como componentes
   (año, mes, día) y nunca pasan por `new Date()` en la zona local: así no se
   corren un día. Solo los instantes (`Date` o ISO con hora) se convierten a la
   zona del negocio.
4. Almacenamiento y APIs **no cambian**: siguen en ISO `AAAA-MM-DD` y con la
   validación que ya tenían. Esto es solo presentación y captura.

## Alcance

- Entrada: los 15 controles de fecha nativos reemplazados por `CampoFecha`
  (`lista/filtro-fecha.tsx` ×2, `orders/cobro-pedido.tsx`,
  `orders/envios-tab.tsx`, `bookings/block-dialog.tsx`,
  `bookings/calendar-toolbar.tsx` ×3, `results/range-picker.tsx` ×2,
  `inbox/entrega-pedido.tsx`, `inventory/reponer-dialog.tsx`,
  `inventory/panel-filtros.tsx`, `pipeline/promociones.tsx` ×2).
- Salida: `pedidos-fechas.ts`, `pedidos-entrega.ts`, `filtro-fechas.ts`,
  `envios.ts`, `etiquetas.ts`, `inventario-reposicion.ts`, `inventario-filtros.ts`,
  `pedidos-ui.ts`, `time/slots.ts`, `time/calendar.ts` y las pantallas que
  formateaban fechas por su cuenta (bandeja, pedidos, envíos, etiquetas/PDF,
  inventario, citas, resultados, promociones, ajustes y laboratorio).
- La etiqueta de envío (vista previa y PDF) sigue la regla (`Entrega: 22 dic` o
  `Entrega: 22 dic, 2027`), sin tocar las reglas de privacidad ni de desborde.
- Zona del negocio en cliente: `ZonaNegocioProvider` (`src/components/zona-negocio.tsx`)
  la baja del layout autenticado (misma fuente que Agenda y Resultados).

## Pruebas

- Unitarias: `tests/unit/fechas.test.ts` (año en la zona del negocio, cambio de
  año, bisiesto, Date vs ISO, fechas civiles sin corrimiento, relativos, hora),
  `tests/unit/campo-fecha.test.ts` (máscara, pegado, borrado por guiones,
  inválida, `min`/`max`, emisión de ISO, HTML del campo) y
  `tests/unit/guardarrail-fechas.test.ts` (falla si aparece `type="date"` fuera
  de `campo-fecha.tsx` o `toLocaleDateString` fuera de `fechas.ts`).
- E2E: filtro de fecha de Pedidos (rango Personalizado), entrega del pedido,
  reposición de Inventario, vigencia de Promociones y seguimiento de cobro,
  incluidos tecleo, pegado, fecha inválida y móvil 390.
