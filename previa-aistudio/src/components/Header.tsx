import React from 'react';
import {
  Sun,
  Moon,
  Package,
  Truck,
  MessageSquare,
  Kanban,
  Users,
  Store,
  FlaskConical,
  Settings,
} from 'lucide-react';
import { BrandConfig } from '@/types';

interface HeaderProps {
  activeTab: 'inventario' | 'envios' | 'bandeja' | 'pipeline' | 'contactos' | 'laboratorio' | 'ajustes';
  setActiveTab: (tab: 'inventario' | 'envios' | 'bandeja' | 'pipeline' | 'contactos' | 'laboratorio' | 'ajustes') => void;
  lowStockCount: number;
  pendingShipmentsCount: number;
  unreadMessagesCount: number;
  onResetData?: () => void;
  onOpenNewProduct?: () => void;
  onOpenNewOrder?: () => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  brand?: BrandConfig;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  lowStockCount,
  pendingShipmentsCount,
  unreadMessagesCount,
  theme,
  setTheme,
  brand,
}) => {

  return (
    <>
      <header className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-4 border-b px-4 py-2.5 pr-16 transition-colors sm:px-6 sm:pr-20"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-bold shadow-xs text-white"
                 style={{ background: brand?.accentColor || 'var(--accent)' }}>
              <Store className="h-5 w-5" />
            </div>
            <div className="max-w-[170px] sm:max-w-[260px] md:max-w-[340px]">
              <div className="flex items-center gap-2">
                <span
                  className="text-[17px] font-extrabold leading-tight truncate tracking-tight"
                  style={{ color: 'var(--ink)' }}
                  title={brand?.storeName?.trim() || 'FERRYCHAT'}
                >
                  {brand?.storeName?.trim() || 'FERRYCHAT'}
                </span>
                <span className="hidden rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 sm:inline-block shrink-0">
                  CRM
                </span>
              </div>
              <span
                className="block text-xs font-medium truncate"
                style={{ color: 'var(--muted)' }}
                title={brand?.slogan?.trim() || 'Ferretería El Martillo'}
              >
                {brand?.slogan?.trim() || 'Ferretería El Martillo'}
              </span>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Secciones">
            {/* Bandeja WhatsApp */}
            <button
              onClick={() => setActiveTab('bandeja')}
              className={`relative flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'bandeja'
                  ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs ring-1 ring-emerald-500'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'bandeja'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 ring-1 ring-emerald-500/50'
              }`}>
                <MessageSquare className="h-4 w-4" />
              </span>
              <span>Bandeja</span>
              {unreadMessagesCount > 0 && (
                <span className="ml-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black bg-rose-600 text-white shadow-2xs">
                  {unreadMessagesCount}
                </span>
              )}
            </button>

            {/* Pipeline de Ventas */}
            <button
              onClick={() => setActiveTab('pipeline')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'pipeline'
                  ? 'bg-violet-600 text-white border-violet-700 shadow-xs ring-1 ring-violet-500'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'pipeline'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300 ring-1 ring-violet-500/50'
              }`}>
                <Kanban className="h-4 w-4" />
              </span>
              <span>Pipeline</span>
            </button>

            {/* Contactos */}
            <button
              onClick={() => setActiveTab('contactos')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'contactos'
                  ? 'bg-sky-600 text-white border-sky-700 shadow-xs ring-1 ring-sky-500'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'contactos'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 ring-1 ring-sky-500/50'
              }`}>
                <Users className="h-4 w-4" />
              </span>
              <span>Contactos</span>
            </button>

            {/* Separator */}
            <div className="mx-1 h-5 w-[1px] bg-slate-300 dark:bg-slate-700 hidden sm:block" />

            {/* Inventario */}
            <button
              id="tab-inv"
              onClick={() => setActiveTab('inventario')}
              className={`relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'inventario'
                  ? 'bg-amber-600 text-white border-amber-700 shadow-xs ring-1 ring-amber-500'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'inventario'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300 ring-1 ring-amber-500/50'
              }`}>
                <Package className="h-4 w-4" />
              </span>
              <span>Inventario</span>
              {lowStockCount > 0 && (
                <span
                  title={`${lowStockCount} productos con stock bajo`}
                  className="ml-0.5 rounded-full px-2 py-0.5 text-[11px] font-black bg-rose-600 text-white shadow-2xs"
                >
                  {lowStockCount}
                </span>
              )}
            </button>

            {/* Envíos */}
            <button
              id="tab-env"
              onClick={() => setActiveTab('envios')}
              className={`relative flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'envios'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs ring-1 ring-blue-500'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'envios'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 ring-1 ring-blue-500/50'
              }`}>
                <Truck className="h-4 w-4" />
              </span>
              <span>Envíos</span>
              {pendingShipmentsCount > 0 && (
                <span
                  title={`${pendingShipmentsCount} pedidos pendientes`}
                  className="ml-0.5 rounded-full px-2 py-0.5 text-[11px] font-black bg-blue-600 text-white shadow-2xs"
                >
                  {pendingShipmentsCount}
                </span>
              )}
            </button>

            {/* Laboratorio */}
            <button
              id="tab-lab"
              onClick={() => setActiveTab('laboratorio')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'laboratorio'
                  ? 'bg-purple-600 text-white border-purple-700 shadow-xs ring-1 ring-purple-500'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'laboratorio'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 ring-1 ring-purple-500/50'
              }`}>
                <FlaskConical className="h-4 w-4" />
              </span>
              <span>Laboratorio</span>
            </button>

            {/* Configuración */}
            <button
              id="tab-ajustes"
              onClick={() => setActiveTab('ajustes')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-extrabold transition-all border ${
                activeTab === 'ajustes'
                  ? 'bg-teal-700 text-white border-teal-800 shadow-xs ring-1 ring-teal-600'
                  : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`flex items-center justify-center p-1 rounded-md shadow-2xs transition-colors ${
                activeTab === 'ajustes'
                  ? 'bg-white/25 text-white ring-1 ring-white/40'
                  : 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300 ring-1 ring-teal-500/50'
              }`}>
                <Settings className="h-4 w-4" />
              </span>
              <span>Configuración</span>
            </button>
          </nav>
        </div>

        {/* Modo día/noche: fijo arriba a la derecha del encabezado (no se baja de línea ni tapa contenido) */}
        <div className="absolute right-4 top-2.5 flex items-center gap-2 sm:right-6">
          {/* Theme Toggle (Día / Noche) */}
          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? 'Cambiar a modo claro (Día)' : 'Cambiar a modo oscuro (Noche)'}
            aria-label="Alternar tema día y noche"
            className="flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:opacity-80 shadow-2xs cursor-pointer"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
          >
            {theme === 'dark' ? (
              <Sun className="h-4.5 w-4.5 text-amber-400" />
            ) : (
              <Moon className="h-4.5 w-4.5 text-slate-700" />
            )}
          </button>
        </div>
      </header>
    </>
  );
};
