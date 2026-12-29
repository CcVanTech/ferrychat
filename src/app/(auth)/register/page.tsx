import { codigoDeInstalacionExigido } from "@/server/auth/registration";
import { RegisterForm } from "./register-form";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  // Al navegador solo va si se pide, nunca el código.
  const pideCodigo = (await codigoDeInstalacionExigido().catch(() => null)) !== null;
  return <RegisterForm pideCodigo={pideCodigo} />;
}
