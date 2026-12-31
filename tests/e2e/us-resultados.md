# Guion E2E — Resultados: ventas, el agente, de dónde llegan y qué se cae

> Automatizado en `scripts/e2e-resultados.mjs` (`pnpm e2e resultados`,
> app viva con los mocks). Spec: [019](../../specs/019-resultados/spec.md).
> Solo contra la app local con mocks y Postgres desechable. `AGENDA` puede
> estar apagada o encendida. El agente necesita `AGENTE_IA=on`, habilitación
> comercial en esa instancia y activación por la dueña (el entorno
> `--aislado` lo siembra), además del cerebro falso en un puerto libre.

La instancia puede traer datos de otros guiones, así que el guion toma una
foto de las cuatro secciones ANTES de sembrar y otra DESPUÉS, y compara la
diferencia. Las filas por anuncio sí son exactas: sus `source_id` son de la
corrida.

## Siembra (caminos reales)

Diez personas escriben por el webhook del wa-mock: tres desde el anuncio R1
(con creativo), una desde R2 (sin imagen), una desde una **publicación**, una
que pide un humano, dos orgánicas, una dada de alta a mano como «referido» que
luego escribe, y una que se lleva al periodo anterior. El agente contesta
(036: un cerebro por el despacho y `/api/bot/messages`; el CRM ya no trae
agente que conteste contra el ai-mock), y el que pide un humano se traspasa
por `POST /api/bot/handoff`. Por la API del pipeline: una venta de $12,000, un trato
perdido por precio, otro ganado-sacado-y-vuelto-a-ganar ($5,000), otro ganado
y devuelto al embudo, un monto de $3,000 en un trato abierto. Meta rechaza un
envío (130472). Por SQL, solo lo que el webhook no puede fabricar: fechas en
el pasado (un lead en silencio 8 días, una ventana por cerrarse, el periodo
anterior) y, con `AGENDA`, citas de cada desenlace más una de prueba.

## Camino verificado

1. Sin rango, las cuatro secciones responden 200 con los últimos 30 días en la
   zona del negocio. Un rango invertido, una fecha inventada, una que no
   existe (31 de febrero) o de varios años → **422 con mensaje**.
2. **Ventas**: +9 prospectos (+1 en el anterior), +2 ganados (el devuelto no
   cuenta; el ganado dos veces, una), +1 perdido, +$17,000.00 ganados, tasa de
   cierre con su denominador, «precio» +1, embudo (+9 en la primera etapa, +2
   están hoy en Ganado, igual que el agregado por origen), hoy en el embudo
   (+$3,000 abiertos, +6 sin monto), una cubeta por día del periodo y la serie
   cuadra con los indicadores. «Hoy» usa el contador de Bandeja y, con
   `PEDIDOS`, el de saldos de Pedidos; métodos, productos y deudores cuadran
   con sus tarjetas por moneda.
3. **Origen y anuncios**: +9 conversaciones (+1 en el anterior); «Anuncio»
   +4/+4/+2; la publicación cuenta como «Sin identificar», no como anuncio;
   lo capturado («Referido») manda; ni una llave de gasto, costo o retorno. R1
   = 3 conversaciones, 3 prospectos, 1 venta (33 % de 3, muestra chica), con
   titular e imagen servida por `/api/media`; R2 = 1/1/1 sin imagen; la
   publicación tiene su fila marcada `post`. El `ctwa_clid` no sale.
4. **El agente**: +9 conversaciones; «contestó el agente» sobre las 9 con
   mensaje del cliente; +9 primeras respuestas medidas (también la escalada,
   si el cerebro manda su aviso antes de traspasar: es respuesta con origen
   IA); +1 «El cliente pidió un humano»; la ficha se mide
   sobre los contactos nuevos. Sin `AGENDA`: `sessions: null`. Con `AGENDA`:
   +4 citas (la de prueba no cuenta), +1 realizada, +1 no llegó, +1 cancelada,
   asistencia sobre las 2 con desenlace.
5. **Qué se está cayendo**: +1 en silencio con sus $3,000 y 8 días; +1 mensaje
   que no llegó con el código de Meta; la ventana por cerrarse con ~3 h.
6. **El Laboratorio no existe para Resultados**: se corre el Laboratorio
   completo y se le inventa un lead a uno de sus contactos; ningún número de
   las cuatro secciones cambia.
7. `/results` carga con sesión y el menú lleva ahí; sin sesión, las cuatro
   rutas de analítica responden 401.

El arnés también comprueba el ancho del scroll interno a 375 px; el recorrido
general de tablet y escritorio lo cubre `scripts/e2e-responsive.mjs`.

## Pantalla `/results` ([spec 143](../../specs/143-resultados-estructura/spec.md))

1. **Hoy** queda antes del selector. Con Pedidos, los saldos y los pedidos
   pendientes no se mueven al ir al periodo anterior. El arnés siembra dos
   pendientes reales, uno entregado y uno de Laboratorio; solo cuentan los
   dos primeros. Por cobrar abre «Con saldo», los no leídos abren «No leídas».
   Por devolver solo aparece con saldo.
2. **Calendario**: tocar «Desde» abre el mes en español (lunes primero, hoy
   marcado, posteriores a hoy deshabilitados). Elegir un día actualiza el
   inicio y pasa el foco a «Hasta»; al elegir el fin se piden los datos una
   sola vez. Si el fin queda antes del inicio, se intercambian. Un rango de
   más de 366 días se rechaza con aviso. Esc cierra primero el calendario
   (foco al botón de fecha) y luego el menú (foco a la píldora). Un atajo
   aplica y cierra.
3. **Avisos**: toda la fila despliega; con más de 5 personas se ven 5 y «Ver
   las N». «Hoy» se pliega y resume avisos y urgentes. La primera ventana indica
   tiempo y «Urgente». «Responder»
   abre `/inbox?contact=<id>`; los fallidos no tienen enlace. El importe en
   riesgo y «Sin alertas urgentes» se comprueban con y sin avisos.
4. **Ventas del periodo** (la barra del rango queda pegada al desplazar): tarjetas Vendido, Cobrado y Ticket promedio, comprueba
   anterior visible y mensaje explícito sin base. Abre «Ver detalle» y
   concilia ambos netos. Repite con cancelaciones de confirmaciones previas
   (incluido 0 confirmado y más de 100 %), importe negativo y ticket nulo.
5. **Gráfica**: Vendido y Cobrado por día, agrupado y rayado; Inicio mueve el
   foco de datos y anuncia ambas series. «Ver tabla» tiene ambas columnas.
   Cambia tipo, curva, series de Pipeline y comparación; sin serie previa no
   hay trazo anterior. La dona y los importes del ranking deben cuadrar.
6. **Pipeline**: nombres reales, tasas con muestra y sin deducir caídas de
   las barras; el paso final puede ser más ancho. Verifica motivos, tiempos
   e importes en el detalle, y saldos abiertos en la tarjeta. Sin `PEDIDOS`,
   sigue disponible junto a la gráfica principal; no hay cifras de Pedidos.
7. **De dónde llegan** inicia plegado, abre la tabla con el botón, usa los
   filtros existentes y muestra «Hoy en venta» y sus notas.
8. **Fotos con datos reales de la BD aislada:** Menta/Noche a 375 y 1440 px,
   con detalle y avisos abiertos, sin base previa, sin Pedidos y con dos
   monedas (importe largo). Comprueba foco visible, sin scroll horizontal,
   color no exclusivo y objetivos de 44 px. Detén los servicios y borra
   el Postgres desechable; nunca uses la demo.
