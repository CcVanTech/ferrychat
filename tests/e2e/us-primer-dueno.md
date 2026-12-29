# El primer dueño y la zona del negocio (spec 125)

Automatizado en `scripts/e2e-primer-dueno.mjs`
(`pnpm e2e primer-dueno --aislado`): necesita una base sin organización.

1. Registrarse por `/register`. **Esperado:** entra; la zona del negocio es la
   del navegador. Con `CODIGO_INSTALACION`, la pantalla pide el código y uno
   malo no registra.
2. Un segundo registro. **Esperado:** 403.
3. Ajustes → Zona horaria (sin agenda), a 1440 y 375. Escribir algo que no
   exista y salir del campo; luego buscar («colombia», «utc-5»), elegir y
   guardar. **Esperado:** «Ninguna zona coincide» y la zona no cambia; cada
   opción lleva su desfase; se ve la hora actual de la zona; se guarda, sin
   desplazamiento horizontal, y queda en Actividad. Una zona inventada, 422.
