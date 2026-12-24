// Panel del ADMINISTRADOR general (superadmin) · vista previa de prueba.
import React, { useState } from 'react';
import { Shield, Plus, Trash2, Lock, Unlock, LogOut, Users, Clock } from 'lucide-react';
import { getDb, usuariosDe, estadoEmpresa, agregarUsuario, borrarUsuario, crearEmpresa, cambiarEstadoEmpresa, setDemoMinutos, cerrarSesion, type Sesion } from './sesion';
import { LIMITE_CUENTAS_POR_WHATSAPP } from './semillas';

const inp = 'h-9 rounded-lg border border-[var(--line)] bg-white px-2.5 text-sm';
const btn = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold cursor-pointer';
const chip: Record<string, string> = {
  activa: 'tag t-ok', demo: 'tag t-warn', bloqueada: 'tag t-bad',
};

function restante(ms?: number) {
  if (!ms) return '';
  const r = Math.max(0, ms - Date.now());
  const m = Math.floor(r / 60000), s = Math.floor((r % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function AdminPanel({ ses }: { ses: Sesion }) {
  const [, refrescar] = useState(0);
  const r = () => refrescar((x) => x + 1);
  React.useEffect(() => { const t = setInterval(r, 1000); return () => clearInterval(t); }, []);
  const db = getDb();
  const [nueva, setNueva] = useState({ nombre: '', whatsapp: '', estado: 'activa' as 'activa' | 'demo' });
  const [nu, setNu] = useState<Record<string, { nombre: string; email: string; clave: string }>>({});
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'bad' | 'warn'; texto: string } | null>(null);
  const [minutos, setMinutos] = useState(String(db.demoMinutos));

  const crear = (e: React.FormEvent) => {
    e.preventDefault();
    const res = crearEmpresa(nueva.nombre, nueva.whatsapp, nueva.estado);
    if ('tipo' in res) setAviso({ tipo: 'bad', texto: res.msg });
    else { setAviso({ tipo: 'ok', texto: `Empresa "${res.nombre}" creada.` }); setNueva({ nombre: '', whatsapp: '', estado: 'activa' }); }
  };

  const addUser = (empId: string) => {
    const f = nu[empId] || { nombre: '', email: '', clave: '' };
    const res = agregarUsuario(empId, f.nombre, f.email, f.clave);
    if (res === true) { setAviso({ tipo: 'ok', texto: `Usuario ${f.email} creado.` }); setNu({ ...nu, [empId]: { nombre: '', email: '', clave: '' } }); }
    else setAviso({ tipo: res.tipo === 'limite' ? 'warn' : 'bad', texto: res.tipo === 'limite' ? `${res.msg} Para más usuarios, activa cuentas extra (se cobran aparte).` : res.msg });
  };
  const setCampo = (empId: string, k: 'nombre' | 'email' | 'clave', v: string) =>
    setNu({ ...nu, [empId]: { ...(nu[empId] || { nombre: '', email: '', clave: '' }), [k]: v } });

  const colorAviso = { ok: 'bg-[var(--ok-bg)] text-[var(--ok)]', bad: 'bg-[var(--bad-bg)] text-[var(--bad)]', warn: 'bg-[var(--warn-bg)] text-[var(--warn)]' };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <header className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-white grid place-items-center"><Shield size={20} /></div>
            <div><b className="text-lg block">FERRYCHAT · Panel de administración</b><span className="text-[13px] text-[var(--muted)]">{ses.nombre} · {db.empresas.length} empresas</span></div>
          </div>
          <button className={`${btn} border border-[var(--line)] bg-white`} onClick={cerrarSesion}><LogOut size={15} /> Cerrar sesión</button>
        </header>

        {aviso && <div className={`rounded-lg px-3 py-2 text-sm mb-4 ${colorAviso[aviso.tipo]}`}>{aviso.texto}</div>}

        <div className="grid md:grid-cols-2 gap-4 mb-6">
          <form onSubmit={crear} className="bg-white border border-[var(--line)] rounded-xl p-4">
            <b className="block mb-3">Crear empresa</b>
            <div className="flex flex-wrap gap-2">
              <input className={`${inp} flex-1 min-w-[140px]`} placeholder="Nombre de la empresa" value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} />
              <input className={`${inp} w-[160px]`} placeholder="WhatsApp +593…" value={nueva.whatsapp} onChange={(e) => setNueva({ ...nueva, whatsapp: e.target.value })} />
              <select className={inp} value={nueva.estado} onChange={(e) => setNueva({ ...nueva, estado: e.target.value as 'activa' | 'demo' })}>
                <option value="activa">Activa</option><option value="demo">Demo</option>
              </select>
              <button className={`${btn} bg-[var(--accent)] text-white`} type="submit"><Plus size={15} /> Crear</button>
            </div>
          </form>
          <div className="bg-white border border-[var(--line)] rounded-xl p-4">
            <b className="block mb-3">Duración de la demo</b>
            <div className="flex items-center gap-2 text-sm">
              <Clock size={16} />
              <input className={`${inp} w-20`} type="number" min={1} value={minutos} onChange={(e) => setMinutos(e.target.value)} /> minutos
              <button className={`${btn} border border-[var(--line)]`} onClick={() => { setDemoMinutos(Number(minutos)); setAviso({ tipo: 'ok', texto: `Las demos nuevas durarán ${getDb().demoMinutos} min.` }); }}>Guardar</button>
            </div>
            <p className="text-xs text-[var(--muted)] mt-2">Aplica a las cuentas que se registren desde ahora.</p>
          </div>
        </div>

        <div className="space-y-3">
          {db.empresas.map((e) => {
            const est = estadoEmpresa(e);
            const us = usuariosDe(e.id);
            const f = nu[e.id] || { nombre: '', email: '', clave: '' };
            return (
              <section key={e.id} className="bg-white border border-[var(--line)] rounded-xl p-4">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                  <div>
                    <b>{e.nombre}</b> <span className={chip[est]}>{est === 'demo' ? `Demo · ${restante(e.demoHasta)}` : est === 'activa' ? 'Activa' : 'Bloqueada'}</span>
                    <div className="text-[13px] text-[var(--muted)]">WhatsApp {e.whatsapp} · <Users size={12} className="inline" /> {us.length}/{LIMITE_CUENTAS_POR_WHATSAPP} cuentas</div>
                  </div>
                  {est === 'activa'
                    ? <button className={`${btn} border border-[rgba(159,18,57,.35)] text-[var(--bad)]`} onClick={() => { cambiarEstadoEmpresa(e.id, 'bloqueada'); r(); }}><Lock size={15} /> Bloquear</button>
                    : <button className={`${btn} bg-[var(--accent)] text-white`} onClick={() => { cambiarEstadoEmpresa(e.id, 'activa'); r(); }}><Unlock size={15} /> Activar plan</button>}
                </div>
                <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
                  {us.map((u) => (
                    <li key={u.email} className="flex items-center justify-between py-1.5">
                      <span>{u.nombre} · <span className="text-[var(--muted)]">{u.email}</span> {u.rol === 'dueno' && <span className="tag t-ok ml-1">dueño</span>}</span>
                      <button className="text-[var(--bad)] cursor-pointer p-1" title="Borrar usuario" onClick={() => { if (confirm(`¿Borrar a ${u.email}?`)) { borrarUsuario(u.email); r(); } }}><Trash2 size={15} /></button>
                    </li>
                  ))}
                  {us.length === 0 && <li className="py-1.5 text-[var(--muted)]">Sin usuarios.</li>}
                </ul>
                <div className="flex flex-wrap gap-2 mt-3">
                  <input className={`${inp} flex-1 min-w-[120px]`} placeholder="Nombre" value={f.nombre} onChange={(ev) => setCampo(e.id, 'nombre', ev.target.value)} />
                  <input className={`${inp} flex-1 min-w-[160px]`} placeholder="correo@empresa.com" value={f.email} onChange={(ev) => setCampo(e.id, 'email', ev.target.value)} />
                  <input className={`${inp} w-[150px]`} type="password" placeholder="Contraseña (mín. 8)" value={f.clave} onChange={(ev) => setCampo(e.id, 'clave', ev.target.value)} />
                  <button className={`${btn} border border-[var(--line)]`} onClick={() => addUser(e.id)}><Plus size={15} /> Agregar usuario</button>
                </div>
              </section>
            );
          })}
        </div>
        <p className="text-center text-xs text-[var(--muted)] mt-6">Vista previa de prueba · datos guardados solo en este navegador</p>
      </div>
    </div>
  );
}
