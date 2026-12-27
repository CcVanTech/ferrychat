import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const raiz = path.resolve(__dirname, "../..");
const leer = (rel: string) => readFileSync(path.join(raiz, rel), "utf8");

describe("cierre 026 de eliminación completa de persona (opción A)", () => {
  const eliminar = leer("src/server/inbox/eliminar.ts");
  const ruta = leer("src/app/api/conversations/[id]/route.ts");

  it("el servicio rechaza el alcance contacto antes de tocar datos y no conserva borrado de contacto", () => {
    expect(eliminar).toContain('motivo: "eliminacion_contacto_no_disponible"');
    expect(eliminar).not.toContain(".delete(schema.contact)");
    expect(eliminar).not.toContain("contacto_con_pedidos");
    expect(eliminar).toContain('alcance: "hilo"');
  });

  it("la ruta valida la query con Zod y responde 409 neutro accionable a autorizados", () => {
    expect(ruta).toContain("leerAlcanceBorrado(req.url)");
    expect(ruta).toMatch(/422,\s*"invalid_query"/);
    expect(ruta).toMatch(/409,\s*"eliminacion_contacto_no_disponible"/);
    expect(ruta).toMatch(/409,\s*"cita_pendiente"/);
    expect(ruta).toContain('404, "not_found"');
    expect(ruta).not.toContain("contacto_con_pedidos");
    expect(ruta).toContain("registrarDenegacionPrivacidad");
    expect(ruta).not.toContain('"/api/conversations/${id}?contacto=1"');
  });

  it("la ruta conserva el borrado de solo hilo con aviso al cerebro y sin contacto eliminado", () => {
    expect(ruta).toContain("avisarOlvido(");
    expect(ruta).toContain("construirEventoOlvido(");
    expect(ruta).toContain("contactDeleted: false");
    expect(ruta).not.toMatch(/contactDeleted:\s*alcance === "contacto"/);
    expect(ruta).toContain('eliminarConversacion(session.organizationId, parsedId.data, "hilo", session.userId)');
  });

  it("la UI de chat ya no ofrece borrar también el contacto y privacidad no ejecuta borrado", () => {
    const dialogoChat = leer("src/components/inbox/delete-conversation-dialog.tsx");
    const inbox = leer("src/components/inbox/inbox-client.tsx");
    const panel = leer("src/components/inbox/contact-panel.tsx");
    const menu = leer("src/components/contacts/menu-contacto.tsx");
    const ficha = leer("src/components/contacts/contacto-panel.tsx");
    expect(dialogoChat).not.toContain("Borrar también el contacto");
    expect(dialogoChat).not.toContain("alsoContact");
    expect(dialogoChat).toContain("Privacidad y datos");
    expect(dialogoChat).not.toContain("Eliminar datos personales");
    expect(inbox).not.toContain("contacto=1");
    expect(inbox).toContain("fetch(`/api/conversations/${id}`, { method: \"DELETE\" })");
    expect(panel).toContain("Privacidad y datos");
    expect(panel).not.toContain("Exportar datos personales");
    expect(panel).not.toContain("Eliminar datos personales");
    expect(menu).toContain("Privacidad y datos");
    expect(menu).not.toContain("Exportar datos personales");
    expect(menu).not.toContain("Eliminar datos personales");
    expect(ficha).toContain("Privacidad y datos");
    expect(ficha).not.toContain("Exportar datos personales");
    expect(ficha).not.toContain("Eliminar datos personales");
    expect(panel).toContain("Eliminar conversación…");
  });
});
