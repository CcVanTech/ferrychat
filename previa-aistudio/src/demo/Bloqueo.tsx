// Pantalla cuando la demo terminó o el admin bloqueó la empresa.
import { Lock, MessageCircle } from 'lucide-react';
import { cerrarSesion } from './sesion';
import { CONTACTO_VENTAS_WHATSAPP } from './semillas';

export default function Bloqueo({ empresa, porDemo }: { empresa: string; porDemo: boolean }) {
  const wa = CONTACTO_VENTAS_WHATSAPP.replace(/\D/g, '');
  const texto = encodeURIComponent(`Hola, quiero activar mi plan de FERRYCHAT para ${empresa}.`);
  return (
    <div className="min-h-screen grid place-items-center p-6 bg-[var(--bg)] text-[var(--ink)]">
      <main className="w-full max-w-[420px] bg-white border border-[var(--line)] rounded-2xl p-8 text-center shadow-[0_4px_24px_rgba(15,23,42,.06)]">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--warn-bg)] text-[var(--warn)] grid place-items-center mb-4"><Lock size={26} /></div>
        <h1 className="text-[22px] font-bold mb-2">{porDemo ? 'Tu prueba terminó: activa tu plan' : 'Cuenta bloqueada'}</h1>
        <p className="text-sm text-[var(--muted)] mb-6">
          {porDemo
            ? <>La demo de <b>{empresa}</b> terminó. Tus datos quedan guardados: escríbenos y activamos tu plan.</>
            : <>La cuenta de <b>{empresa}</b> está bloqueada. Escríbenos para reactivarla.</>}
        </p>
        <a className="flex items-center justify-center gap-2 w-full h-[46px] rounded-[10px] bg-[var(--accent)] text-white font-bold text-[15px]"
          href={`https://wa.me/${wa}?text=${texto}`} target="_blank" rel="noreferrer">
          <MessageCircle size={18} /> Activar por WhatsApp
        </a>
        <button className="mt-3 text-sm font-semibold text-[var(--accent)] cursor-pointer" onClick={cerrarSesion}>Cerrar sesión</button>
      </main>
    </div>
  );
}
