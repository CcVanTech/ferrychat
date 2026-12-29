# 129 — Quitar del equipo y contraseñas

Arnés: `pnpm e2e cuentas --aislado` (mocks, `PEDIDOS=on`, datos ficticios).

## Guion

1. El Propietario añade a una persona (Vendedor). Ella entra desde el móvil con la contraseña del alta y
   tiene que crear la suya antes de ver nada.
2. Ajustes → Equipo → la persona → «Restablecer contraseña» → confirmar. La temporal se ve una sola vez.
3. Ella queda fuera. Entra con la temporal y solo puede crear la suya: cualquier página lleva a
   «Crea tu contraseña» y la API responde 403 `password_change_required`.
4. Ni la anterior ni la temporal vuelven a valer.
5. Ajustes → Mi cuenta → «Contraseña»: con la actual equivocada falla; con la buena cambia y sigue dentro.
6. En móvil, el Propietario la quita con la sesión abierta. Con un cobro pendiente a su cargo, el diálogo
   dice cuántos y obliga a elegir relevo.
7. Ella queda fuera y no puede volver a entrar.
8. El Propietario la vuelve a añadir con el mismo correo (aunque escriba otro nombre): el diálogo avisa
   de que conserva el anterior y ella entra con la contraseña nueva, que vuelve a tener que cambiar.
9. Ajustes → Equipo → Actividad dice quién y a quién; ninguna contraseña aparece.

## Criterios de aceptación

- A 390 px no hay desplazamiento horizontal y los botones miden al menos 44 px.
- Solo el Propietario ve y puede usar las dos acciones; nunca sobre sí mismo ni sobre otro Propietario
  (`tests/unit/cuentas-equipo-postgres.test.ts`).
