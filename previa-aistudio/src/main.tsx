import {createRoot} from 'react-dom/client';
import { useEffect, useState } from 'react';
import './index.css';
import { getSesion, activarEmpresa, cerrarSesion, empresaDe, estadoEmpresa, type Sesion } from './demo/sesion';
import Login from './demo/Login';
import AdminPanel from './demo/AdminPanel';
import Bloqueo from './demo/Bloqueo';

const root = createRoot(document.getElementById('root')!);

// Pastilla inferior: empresa, usuario, contador de la demo y cerrar sesión.
function Pastilla({ ses }: { ses: Sesion }) {
  const [, tic] = useState(0);
  useEffect(() => { const t = setInterval(() => tic((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const emp = empresaDe(ses.empresaId);
  // Si la demo venció o el admin la bloqueó, se recarga para mostrar la pantalla de bloqueo.
  useEffect(() => { if (estadoEmpresa(emp) === 'bloqueada') location.reload(); });
  const demo = emp?.estado === 'demo' && emp.demoHasta ? Math.max(0, emp.demoHasta - Date.now()) : null;
  return (
    <div className="fixed bottom-3 left-3 z-[9999] flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs shadow">
      <span><b>{emp?.nombre}</b> · {ses.nombre}</span>
      {demo !== null && (
        <span className="tag t-warn">Demo: {Math.floor(demo / 60000)}:{String(Math.floor((demo % 60000) / 1000)).padStart(2, '0')}</span>
      )}
      <button className="font-semibold text-[var(--accent)] cursor-pointer" onClick={cerrarSesion}>Cerrar sesión</button>
    </div>
  );
}

// Login de PRUEBA: admin → panel; empresa bloqueada o demo vencida → bloqueo; si no, la app con sus datos.
async function abrir(ses: Sesion) {
  if (ses.rol === 'superadmin') { root.render(<AdminPanel ses={ses} />); return; }
  const emp = empresaDe(ses.empresaId);
  if (!emp) { cerrarSesion(); return; } // usuario o empresa borrados por el admin
  if (estadoEmpresa(emp) === 'bloqueada') { root.render(<Bloqueo empresa={emp.nombre} porDemo={emp.estado === 'demo'} />); return; }
  activarEmpresa(emp.id);
  const { default: App } = await import('./App.tsx');
  root.render(<><App /><Pastilla ses={ses} /></>);
}

const ses = getSesion();
if (ses) abrir(ses);
else root.render(<Login onEntrar={(s) => { location.hash = ''; abrir(s); }} />);
