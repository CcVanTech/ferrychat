import React, { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { iniciarSesion, registrarEmpresaDemo, getDb, type Sesion } from './sesion';

const input = 'w-full h-11 rounded-[10px] border border-[var(--line)] bg-white px-3 text-[15px] mb-4 focus:outline-2 focus:outline-[var(--accent)] focus:border-[var(--accent)]';
const label = 'block text-[13px] font-semibold mb-1.5';
const boton = 'w-full h-[46px] rounded-[10px] bg-[var(--accent)] text-white font-bold text-[15px] hover:brightness-95 cursor-pointer';

export default function Login({ onEntrar }: { onEntrar: (s: Sesion) => void }) {
  const [modo, setModo] = useState<'entrar' | 'crear'>('entrar');
  const [aviso, setAviso] = useState<{ tipo: 'bad' | 'warn' | 'ok'; texto: React.ReactNode } | null>(null);
  const [f, setF] = useState({ nombre: '', email: '', clave: '', whatsapp: '', empresa: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const entrar = (e: React.FormEvent) => {
    e.preventDefault();
    const r = iniciarSesion(f.email, f.clave);
    if (typeof r === 'string') setAviso({ tipo: 'bad', texto: r });
    else onEntrar(r);
  };

  const crear = (e: React.FormEvent) => {
    e.preventDefault();
    const r = registrarEmpresaDemo(f.empresa, f.whatsapp, f.nombre, f.email, f.clave);
    if (r === true) {
      const ses = iniciarSesion(f.email, f.clave);
      if (typeof ses !== 'string') onEntrar(ses);
    } else if (r.tipo === 'limite') {
      setAviso({ tipo: 'warn', texto: <><b>Tu plan incluye 2 cuentas por número de WhatsApp.</b><br />{r.msg} Pide cuentas extra al administrador.</> });
    } else setAviso({ tipo: 'bad', texto: r.msg });
  };

  const colores = {
    bad: 'bg-[var(--bad-bg)] text-[var(--bad)] border-[rgba(159,18,57,.35)]',
    warn: 'bg-[var(--warn-bg)] text-[var(--warn)] border-[rgba(154,52,18,.35)]',
    ok: 'bg-[var(--ok-bg)] text-[var(--ok)] border-[rgba(6,95,70,.35)]',
  };

  return (
    <div className="min-h-screen grid place-items-center p-6 bg-[var(--bg)] text-[var(--ink)]">
      <main className="w-full max-w-[400px] bg-white border border-[var(--line)] rounded-2xl p-8 shadow-[0_4px_24px_rgba(15,23,42,.06)]">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[var(--accent)] grid place-items-center text-white"><MessageSquare size={22} /></div>
          <div><b className="block text-lg">FERRYCHAT</b><span className="text-[13px] text-[var(--muted)]">Inventario, envíos y ventas</span></div>
        </div>
        <h1 className="text-[22px] font-bold mb-1">{modo === 'entrar' ? 'Inicia sesión' : 'Crear cuenta'}</h1>
        <p className="text-sm text-[var(--muted)] mb-6">{modo === 'entrar' ? 'Entra con el correo de tu empresa.' : `Prueba FERRYCHAT gratis por ${getDb().demoMinutos} minutos con datos de ejemplo.`}</p>
        {aviso && <div className={`rounded-[10px] px-3 py-2.5 text-[13px] mb-4 border leading-snug ${colores[aviso.tipo]}`}>{aviso.texto}</div>}

        {modo === 'entrar' ? (
          <form onSubmit={entrar}>
            <label className={label} htmlFor="email">Correo</label>
            <input id="email" className={input} type="email" placeholder="tu@empresa.com" value={f.email} onChange={set('email')} autoComplete="email" />
            <label className={label} htmlFor="clave">Contraseña</label>
            <input id="clave" className={input} type="password" placeholder="••••••••" value={f.clave} onChange={set('clave')} autoComplete="current-password" />
            <div className="flex justify-end -mt-1 mb-5 text-[13px]"><a className="text-[var(--accent)] font-semibold" href="#" onClick={(e) => { e.preventDefault(); setAviso({ tipo: 'warn', texto: 'En la versión real llegará un correo para cambiar la contraseña.' }); }}>¿Olvidaste tu contraseña?</a></div>
            <button className={boton} type="submit">Entrar</button>
          </form>
        ) : (
          <form onSubmit={crear}>
            <label className={label} htmlFor="empresa">Nombre de tu empresa</label>
            <input id="empresa" className={input} value={f.empresa} onChange={set('empresa')} placeholder="Mi Negocio" />
            <label className={label} htmlFor="nombre">Tu nombre</label>
            <input id="nombre" className={input} value={f.nombre} onChange={set('nombre')} placeholder="Nombre y apellido" />
            <label className={label} htmlFor="wa">WhatsApp de la empresa</label>
            <input id="wa" className={input} value={f.whatsapp} onChange={set('whatsapp')} placeholder="+593 99 111 2222" />
            <label className={label} htmlFor="email2">Correo</label>
            <input id="email2" className={input} type="email" value={f.email} onChange={set('email')} placeholder="tu@empresa.com" />
            <label className={label} htmlFor="clave2">Contraseña (mín. 8)</label>
            <input id="clave2" className={input} type="password" value={f.clave} onChange={set('clave')} placeholder="••••••••" />
            <button className={boton} type="submit">Crear cuenta y empezar demo</button>
          </form>
        )}

        <p className="mt-5 mb-2 text-center text-[13px] text-[var(--muted)]">
          {modo === 'entrar' ? '¿Aún no usas FERRYCHAT?' : '¿Ya tienes cuenta?'}
        </p>
        <button type="button" className="w-full h-[42px] rounded-[10px] border border-[var(--accent)] text-[var(--accent)] font-bold text-sm cursor-pointer hover:bg-[var(--ok-bg)]"
          onClick={() => { setAviso(null); setModo(modo === 'entrar' ? 'crear' : 'entrar'); }}>
          {modo === 'entrar' ? 'Crear cuenta (demo gratis)' : 'Inicia sesión'}
        </button>
        <p className="mt-3 text-center text-[11px] text-[var(--muted)]">Vista previa de prueba · login local, sin servidor</p>
      </main>
    </div>
  );
}
