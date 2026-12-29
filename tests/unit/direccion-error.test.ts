import { describe, expect, it } from "vitest";
import { mensajeErrorDireccion } from "@/lib/direccion-error";

describe("091 mensaje de error al guardar una dirección", () => {
  it("un 422 usa el mensaje claro del servidor (invalid_params, invalid_address, calle vacía)", () => {
    expect(mensajeErrorDireccion({ status: 422, code: "invalid_params", message: "Calle y número no pueden quedar vacíos" }))
      .toBe("Calle y número no pueden quedar vacíos");
    expect(mensajeErrorDireccion({ status: 422, code: "invalid_address", message: "La dirección elegida ya no existe" }))
      .toBe("La dirección elegida ya no existe");
  });
  it("un 422 sin mensaje cae a un genérico", () => {
    expect(mensajeErrorDireccion({ status: 422, code: "invalid_body", message: "   " }))
      .toBe("No se pudo guardar la dirección.");
  });
  it("un 404 explica que el contacto o la dirección ya no existen", () => {
    expect(mensajeErrorDireccion({ status: 404, code: "not_found", message: "x" }))
      .toBe("El contacto o la dirección ya no existen. Cierra y vuelve a abrir la ficha.");
  });
  it("un 5xx no suelta el detalle técnico", () => {
    expect(mensajeErrorDireccion({ status: 500, code: "internal", message: "detalle interno" }))
      .toBe("El servidor no pudo guardar la dirección. Intenta de nuevo.");
    expect(mensajeErrorDireccion({ status: 503, code: "db_unavailable" }))
      .toBe("El servidor no pudo guardar la dirección. Intenta de nuevo.");
  });
  it("sin respuesta (red caída) pide revisar la conexión", () => {
    expect(mensajeErrorDireccion({})).toBe("No se pudo guardar. Revisa tu conexión y vuelve a intentar.");
  });
});
