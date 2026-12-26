/**
 * 098 — Con la política de perfiles aplicada (instalación nueva), quien se da de
 * alta en Equipo no tiene acceso hasta que el propietario le asigne un perfil.
 * Sin aplicar no hace nada.
 *
 * `pedir(metodo, ruta, cuerpo)` usa la sesión del propietario y devuelve
 * `{ status, json }`. Devuelve si la política está aplicada.
 */
export async function asignarPerfilSiAplica(pedir, correo, clave = "vendedor") {
  const estado = await pedir("GET", "/api/settings/team/permisos");
  if (estado.status !== 200) throw new Error(`No se pudo leer el estado de permisos: ${estado.status}`);
  if (!estado.json?.politicaActiva) return false;
  const equipo = await pedir("GET", "/api/settings/team");
  // Better Auth guarda el correo en minúsculas; el RUN de los guiones va en mayúsculas.
  const miembro = equipo.json?.members?.find((m) => String(m.email ?? "").toLowerCase() === correo.toLowerCase());
  if (!miembro) throw new Error("No se encontró a la persona recién dada de alta");
  const r = await pedir("PUT", `/api/settings/team/permisos/miembros/${miembro.id}`, {
    destino: { tipo: "sistema", clave },
  });
  if (r.status !== 200) throw new Error(`No se pudo asignar el perfil: ${r.status}`);
  return true;
}
