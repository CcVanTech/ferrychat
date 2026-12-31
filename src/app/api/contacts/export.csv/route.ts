import { withAuth } from "@/lib/api";
import { exportarContactos } from "@/server/contactos-exportar";

export const dynamic = "force-dynamic";

export const POST = withAuth(exportarContactos);
