import { describe, expect, it } from "vitest";
import { conTurnoDeContrasena, TurnoOcupado } from "@/lib/auth/turno-de-contrasena";

const pendiente = () => {
  let soltar!: () => void;
  const promesa = new Promise<void>((r) => (soltar = r));
  return { promesa, soltar };
};
const pausa = () => new Promise((r) => setTimeout(r, 20));

describe("turno de contraseñas", () => {
  it("quien se cansa de esperar recibe un error claro y no corre; nunca van dos a la vez", async () => {
    const primera = pendiente();
    const orden: string[] = [];
    const a = conTurnoDeContrasena(async () => { await primera.promesa; orden.push("a"); });
    const b = conTurnoDeContrasena(async () => void orden.push("b"), 30);
    const c = conTurnoDeContrasena(async () => void orden.push("c"), 5_000);
    await expect(b).rejects.toBeInstanceOf(TurnoOcupado);
    await pausa();
    expect(orden).toEqual([]);
    primera.soltar();
    await Promise.all([a, c]);
    expect(orden).toEqual(["a", "c"]);
  });

  it("una tarea que falla suelta el turno", async () => {
    await expect(conTurnoDeContrasena(async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(conTurnoDeContrasena(async () => 1, 100)).resolves.toBe(1);
  });
});
