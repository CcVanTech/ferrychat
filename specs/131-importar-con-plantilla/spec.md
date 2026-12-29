# 131 — Importar con plantilla y archivos de Excel

Spec ligero, **escrito junto con la implementación**: documenta, no precede.
Toca los diálogos de importar inventario (080) y contactos (027). No cambia
modelo de datos, permisos ni API.

## Qué se ve

- Paso 1: «Descargar plantilla» y «¿Qué va en cada columna?». Paso 2: elegir o
  arrastrar un CSV, con la vista previa de siempre.
- Selector común (`ui/selector-archivo.tsx`): un solo archivo `.csv`/`.txt`;
  rechaza con motivo; el mismo archivo se puede volver a elegir.

## Plantilla

- Sale de la definición de columnas del importador.
- `;`, BOM y CRLF: Excel en español usa `;` como separador de listas (la coma es
  su decimal) y sin BOM rompe los acentos. Sin línea `sep=;`: con ella Excel
  ignora el BOM y la pierde al guardar. En un equipo cuyo separador de listas
  sea la coma se abriría en una sola columna.
- Los ejemplos se reconocen (SKU `EJEMPLO-1`/`EJEMPLO-2`; nombres exactos en
  contactos), se ven en la vista previa como omitidos y no se importan.

## Lectura de archivos de Excel

- UTF-8 (con o sin BOM), UTF-16 con BOM y, si no es UTF-8 válido, Windows-1252
  **con aviso** en la vista previa.
- Las comillas solo abren texto al inicio del campo (los espacios de alrededor no
  cuentan); en medio son un carácter más (`1/2"`). Si tras la de cierre hay más
  texto, el campo se toma como está escrito; sin cierre, error con la línea.
  Límite: una comilla inicial sin pareja se cierra con una medida posterior que
  quede justo antes de un separador, y esas filas se juntan.
- Un `.xlsx`/`.xls` se rechaza explicando cómo guardarlo como CSV.
- Un SKU o teléfono en notación científica (`5,93991E+11`) es error.
- Los números se leen como antes: «8,50», «8,5»; «1.234» y «1,234» son millares.

## Fuera de alcance

- «CSV» a secas de Excel para Mac (Mac Roman): se leería como Windows-1252, con
  el aviso, y los acentos saldrían mal. Se resuelve con «CSV UTF-8».

## Exportar

Catálogo, respaldo, selección y movimientos salen como la plantilla: `;`, BOM,
CRLF y coma decimal en los importes (sin separador de millares). Las columnas no
cambian de nombre. Un texto que Excel tomaría por fórmula lleva `'` delante y el
importador la quita, así que exportar e importar no cambia nada. Los archivos
exportados antes (coma y punto decimal) se siguen importando.

## Pruebas

`tests/unit/importar-excel.test.ts`, `tests/unit/importar-plantilla.test.ts`, `tests/unit/exportar-excel.test.ts` y
la sección de interfaz de `tests/e2e/us-importar.md`.
