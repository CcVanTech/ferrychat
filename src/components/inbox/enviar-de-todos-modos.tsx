import { Button } from "@/components/ui/button";
import { liberarSinAnotar, MENSAJE_SIN_ANOTAR } from "@/lib/envio";

/** Solo aparece cuando el envío quedó en duda y no hay rastro en el hilo. */
export function EnviarDeTodosModos({ error, onEnviar }: { error: string | null; onEnviar: () => void }) {
  if (error !== MENSAJE_SIN_ANOTAR) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        liberarSinAnotar();
        onEnviar();
      }}
    >
      Enviar de todos modos
    </Button>
  );
}
