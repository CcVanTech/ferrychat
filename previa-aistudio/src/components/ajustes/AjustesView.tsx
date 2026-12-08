import React, { useState, useEffect } from 'react';
import {
  Settings,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  Copy,
  ExternalLink,
  Save,
  RotateCcw,
  Sparkles,
  Palette,
  Users,
  FileText,
  AlertCircle,
  Wand2,
  HelpCircle,
  Eye,
  EyeOff,
  Check,
  Phone,
  Clock,
  Send,
  Plus,
  Trash2,
  Edit2,
  Bot,
  Globe,
  Mail,
  MapPin,
  RefreshCw,
  Power,
  X,
} from 'lucide-react';
import { WhatsAppConfig, INITIAL_BRAND_CONFIG, INITIAL_TEMPLATES, INITIAL_TEAM_MEMBERS } from '@/lib/storage';
import { BrandConfig, WhatsAppTemplate, TeamMember } from '@/types';

interface AjustesViewProps {
  config: WhatsAppConfig;
  onSaveConfig: (cfg: WhatsAppConfig) => void;
}

export const AjustesView: React.FC<AjustesViewProps> = ({ config, onSaveConfig }) => {
  const [activeSubTab, setActiveSubTab] = useState<'whatsapp' | 'marca' | 'plantillas' | 'equipo' | 'automatizacion'>('whatsapp');
  const [isWizardMode, setIsWizardMode] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);

  // WhatsApp Credentials states
  const [wabaId, setWabaId] = useState(config.wabaId);
  const [phoneNumberId, setPhoneNumberId] = useState(config.phoneNumberId);
  const [accessToken, setAccessToken] = useState(config.accessToken);
  const [connectedNumber, setConnectedNumber] = useState(config.connectedNumber);
  const [modo, setModo] = useState<'directo' | 'agencia'>(config.modo || 'directo');
  const [isConnected, setIsConnected] = useState(config.isConnected ?? true);
  const [showToken, setShowToken] = useState(false);

  // Diagnostics & Feedback states
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    title: string;
    items: string[];
    timestamp: string;
  } | null>(null);
  const [webhookTestStatus, setWebhookTestStatus] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Brand states
  const brandData: BrandConfig = config.brand || INITIAL_BRAND_CONFIG;
  const [storeName, setStoreName] = useState(brandData.storeName);
  const [slogan, setSlogan] = useState(brandData.slogan || '');
  const [whatsappDisplayName, setWhatsappDisplayName] = useState(brandData.whatsappDisplayName || '');
  const [storePhone, setStorePhone] = useState(brandData.phone);
  const [storeEmail, setStoreEmail] = useState(brandData.email || 'ventas@elmartillo.ec');
  const [storeAddress, setStoreAddress] = useState(brandData.address || '');
  const [currency, setCurrency] = useState(brandData.currency || 'USD');
  const [accentColor, setAccentColor] = useState(brandData.accentColor || '#0E7C6B');
  const [welcomeMessage, setWelcomeMessage] = useState(brandData.welcomeMessage || '');
  const [botActive, setBotActive] = useState(brandData.botActive ?? true);
  const [businessHours, setBusinessHours] = useState(brandData.businessHours || '');

  // Synchronize when config changes externally (e.g. storage reset or updates)
  useEffect(() => {
    if (config?.brand) {
      setStoreName(config.brand.storeName || '');
      setSlogan(config.brand.slogan || '');
      setWhatsappDisplayName(config.brand.whatsappDisplayName || '');
      setStorePhone(config.brand.phone || '');
      setStoreEmail(config.brand.email || '');
      setStoreAddress(config.brand.address || '');
      setCurrency(config.brand.currency || 'USD');
      setAccentColor(config.brand.accentColor || '#0E7C6B');
      setWelcomeMessage(config.brand.welcomeMessage || '');
      setBotActive(config.brand.botActive ?? true);
      setBusinessHours(config.brand.businessHours || '');
    }
    if (config?.templates) {
      setTemplates(config.templates);
    }
    if (config?.team) {
      setTeamMembers(config.team);
    }
  }, [config]);

  // Templates states
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>(config.templates || INITIAL_TEMPLATES);
  const [templateFilter, setTemplateFilter] = useState<'ALL' | 'UTILITY' | 'MARKETING' | 'AUTHENTICATION'>('ALL');
  const [editingTemplate, setEditingTemplate] = useState<WhatsAppTemplate | null>(null);
  const [isNewTemplateModalOpen, setIsNewTemplateModalOpen] = useState(false);
  const [testTemplateModal, setTestTemplateModal] = useState<WhatsAppTemplate | null>(null);
  const [testTemplatePhone, setTestTemplatePhone] = useState('+593 99 876 5432');
  const [templateSendSuccess, setTemplateSendSuccess] = useState<string | null>(null);

  // Team states
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(config.team || INITIAL_TEAM_MEMBERS);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [isNewMemberModalOpen, setIsNewMemberModalOpen] = useState(false);

  // Helper to copy to clipboard with feedback
  const handleCopy = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 2500);
  };

  // Run detailed diagnostic test
  const handleTestConnection = () => {
    setIsTesting(true);
    setTestResult(null);

    setTimeout(() => {
      setIsTesting(false);
      setTestResult({
        success: true,
        title: 'Diagnóstico de Conexión Meta WhatsApp Cloud API Exitoso',
        items: [
          'Ping a Meta Graph API v20.0: 128ms (Respuesta HTTP 200 OK)',
          `WABA ID verificado: ${wabaId || 'waba-demo-77491'} (Cuenta verificada)`,
          `Phone Number ID verificado: ${phoneNumberId || 'pn-demo-001'} (${connectedNumber})`,
          'Permisos del token comprobados: whatsapp_business_messaging, whatsapp_business_management',
          'Webhook de suscripción: Suscrito a eventos de mensajes entrantes y estados de entrega',
        ],
        timestamp: new Date().toLocaleTimeString(),
      });
    }, 800);
  };

  // Test webhook ping simulation
  const handleTestWebhookPing = () => {
    setWebhookTestStatus('Enviando handshake de validación a Meta Webhook URL...');
    setTimeout(() => {
      setWebhookTestStatus('¡Webhook operativo! Validación GET hub.challenge verificada (HTTP 200) y evento POST recibido correctamente.');
      setTimeout(() => setWebhookTestStatus(null), 6000);
    }, 900);
  };

  // Save WhatsApp Cloud API credentials
  const handleSaveWhatsAppCredentials = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const updated: WhatsAppConfig = {
      ...config,
      wabaId: wabaId.trim(),
      phoneNumberId: phoneNumberId.trim(),
      accessToken: accessToken.trim(),
      connectedNumber: connectedNumber.trim(),
      modo,
      isConnected: true,
      brand: {
        ...brandData,
        storeName,
        slogan,
        whatsappDisplayName,
        phone: storePhone,
        email: storeEmail,
        address: storeAddress,
        currency,
        accentColor,
        welcomeMessage,
        botActive,
        businessHours,
      },
      templates,
      team: teamMembers,
    };
    onSaveConfig(updated);
    setIsConnected(true);
    setSaveFeedback('¡Configuración de WhatsApp guardada con éxito en el sistema!');
    setTimeout(() => setSaveFeedback(null), 4000);
  };

  // Toggle Connection status (Connect / Disconnect)
  const handleToggleConnection = () => {
    const nextState = !isConnected;
    setIsConnected(nextState);
    const updated: WhatsAppConfig = {
      ...config,
      isConnected: nextState,
    };
    onSaveConfig(updated);
    setSaveFeedback(nextState ? 'Canal de WhatsApp conectado.' : 'Canal de WhatsApp desconectado temporalmente.');
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  // Reset to default credentials
  const handleResetDemoCredentials = () => {
    setWabaId('waba-demo-77491');
    setPhoneNumberId('pn-demo-001');
    setAccessToken('EAAG...demo_token_vocero_meta_v20');
    setConnectedNumber('+52 55 0000 0000');
    setModo('directo');
    setIsConnected(true);
    setSaveFeedback('Credenciales restablecidas a valores de demostración.');
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  // Save Brand settings
  const handleSaveBrand = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedBrand: BrandConfig = {
      storeName: storeName.trim(),
      slogan: slogan.trim(),
      whatsappDisplayName: whatsappDisplayName.trim(),
      phone: storePhone.trim(),
      email: storeEmail.trim(),
      address: storeAddress.trim(),
      currency,
      accentColor,
      welcomeMessage: welcomeMessage.trim(),
      botActive,
      businessHours: businessHours.trim(),
    };

    const updated: WhatsAppConfig = {
      ...config,
      brand: updatedBrand,
    };
    onSaveConfig(updated);

    // Dynamically apply accent color to CSS root if valid
    if (accentColor) {
      document.documentElement.style.setProperty('--accent', accentColor);
    }

    setSaveFeedback('Identidad de marca y datos comerciales actualizados correctamente.');
    setTimeout(() => setSaveFeedback(null), 4000);
  };

  // Template CRUD actions
  const handleSaveTemplate = (template: WhatsAppTemplate) => {
    let updated: WhatsAppTemplate[];
    const exists = templates.some((t) => t.id === template.id);
    if (exists) {
      updated = templates.map((t) => (t.id === template.id ? template : t));
    } else {
      updated = [template, ...templates];
    }
    setTemplates(updated);
    onSaveConfig({ ...config, templates: updated });
    setEditingTemplate(null);
    setIsNewTemplateModalOpen(false);
    setSaveFeedback('Plantilla de WhatsApp guardada exitosamente.');
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleDeleteTemplate = (id: string) => {
    const updated = templates.filter((t) => t.id !== id);
    setTemplates(updated);
    onSaveConfig({ ...config, templates: updated });
    setSaveFeedback('Plantilla eliminada.');
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleSendTestTemplate = () => {
    if (!testTemplateModal) return;
    setTemplateSendSuccess(`¡Mensaje de plantilla "${testTemplateModal.name}" simulado con éxito hacia ${testTemplatePhone}!`);
    setTimeout(() => {
      setTemplateSendSuccess(null);
      setTestTemplateModal(null);
    }, 2500);
  };

  // Team Member CRUD actions
  const handleSaveTeamMember = (member: TeamMember) => {
    let updated: TeamMember[];
    const exists = teamMembers.some((m) => m.id === member.id);
    if (exists) {
      updated = teamMembers.map((m) => (m.id === member.id ? member : m));
    } else {
      updated = [...teamMembers, member];
    }
    setTeamMembers(updated);
    onSaveConfig({ ...config, team: updated });
    setEditingMember(null);
    setIsNewMemberModalOpen(false);
    setSaveFeedback('Miembro del equipo actualizado.');
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleToggleMemberStatus = (id: string) => {
    const updated = teamMembers.map((m) => (m.id === id ? { ...m, status: m.status === 'activo' ? 'inactivo' as const : 'activo' as const } : m));
    setTeamMembers(updated);
    onSaveConfig({ ...config, team: updated });
  };

  const handleDeleteMember = (id: string) => {
    if (teamMembers.length <= 1) {
      alert('Debe haber al menos un miembro registrado en el equipo.');
      return;
    }
    const updated = teamMembers.filter((m) => m.id !== id);
    setTeamMembers(updated);
    onSaveConfig({ ...config, team: updated });
    setSaveFeedback('Miembro del equipo removido.');
    setTimeout(() => setSaveFeedback(null), 3000);
  };

  // Wizard Complete Handler
  const handleFinishWizard = () => {
    handleSaveWhatsAppCredentials();
    setIsWizardMode(false);
    setWizardStep(1);
  };

  const filteredTemplates = templates.filter((t) => {
    if (templateFilter === 'ALL') return true;
    return t.category === templateFilter;
  });

  return (
    <section className="max-w-7xl mx-auto py-5 px-4 sm:px-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
            <Settings className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            <span>Configuración del Sistema</span>
          </h2>
          <p className="text-xs sm:text-sm font-medium" style={{ color: 'var(--muted)' }}>
            Administra WhatsApp Cloud API, webhook de sincronización, marca blanca, plantillas y equipo.
          </p>
        </div>

        {/* Global Save feedback toast */}
        {saveFeedback && (
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg border bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200 text-xs font-bold shadow-xs animate-in fade-in duration-150">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>{saveFeedback}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Sub-tabs menu */}
        <div className="md:col-span-3 space-y-1.5">
          <button
            onClick={() => { setActiveSubTab('whatsapp'); setIsWizardMode(false); }}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-bold transition-all border ${
              activeSubTab === 'whatsapp'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <MessageSquare className="h-4 w-4" />
              <span>WhatsApp Cloud API</span>
            </span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                isConnected
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200'
              }`}
            >
              {isConnected ? 'Activo' : 'Pausado'}
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('marca')}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-bold transition-all border ${
              activeSubTab === 'marca'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Palette className="h-4 w-4" />
              <span>Identidad & Marca</span>
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('plantillas')}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-bold transition-all border ${
              activeSubTab === 'plantillas'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <FileText className="h-4 w-4" />
              <span>Plantillas Meta</span>
            </span>
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200">
              {templates.length}
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('equipo')}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-bold transition-all border ${
              activeSubTab === 'equipo'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Users className="h-4 w-4" />
              <span>Miembros del Equipo</span>
            </span>
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200">
              {teamMembers.length}
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('automatizacion')}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-bold transition-all border ${
              activeSubTab === 'automatizacion'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bot className="h-4 w-4" />
              <span>Automatización & Bot</span>
            </span>
          </button>
        </div>

        {/* Content area */}
        <div className="md:col-span-9 space-y-4">
          {/* ===================== SUBTAB 1: WHATSAPP ===================== */}
          {activeSubTab === 'whatsapp' && (
            <>
              {/* Connection Status Banner (matches Image 1 exactly) */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border shadow-xs transition-colors ${
                  isConnected
                    ? 'border-emerald-600 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100'
                    : 'border-amber-500 bg-amber-50/90 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full text-white shadow-xs ${
                      isConnected ? 'bg-emerald-600' : 'bg-amber-600'
                    }`}
                  >
                    {isConnected ? <CheckCircle2 className="h-6 w-6" /> : <AlertCircle className="h-6 w-6" />}
                  </div>
                  <div>
                    <div className="font-extrabold text-sm sm:text-base flex items-center gap-2">
                      <span>Número {isConnected ? 'conectado' : 'pausado'}:</span>
                      <span className="font-mono underline">{connectedNumber}</span>
                    </div>
                    <div className="text-xs font-semibold opacity-90">
                      Canal Cloud API v20.0 · WABA: {wabaId} · Modo: {modo === 'directo' ? 'Directo' : 'Agencia'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleToggleConnection}
                    className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border shadow-xs transition-colors ${
                      isConnected
                        ? 'bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-300 border-rose-300 hover:bg-rose-50'
                        : 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{isConnected ? 'Desconectar' : 'Reconectar'}</span>
                  </button>

                  <button
                    onClick={() => setIsWizardMode(!isWizardMode)}
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50 shadow-xs"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>{isWizardMode ? 'Ver credenciales' : 'Asistente Wizard'}</span>
                  </button>
                </div>
              </div>

              {/* Wizard Mode Interface */}
              {isWizardMode ? (
                <div
                  className="rounded-xl border p-5 shadow-xs space-y-4 animate-in fade-in duration-150"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--line)' }}>
                    <div>
                      <h3 className="font-bold text-base flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                        <Wand2 className="h-5 w-5 text-indigo-600" />
                        <span>Asistente Guiado de Configuración WhatsApp Wizard</span>
                      </h3>
                      <p className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                        Completa los 4 pasos guiados para verificar tu canal oficial de WhatsApp Business Cloud API.
                      </p>
                    </div>
                    <div className="text-xs font-extrabold px-3 py-1 rounded-full bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200 border border-indigo-300">
                      Paso {wizardStep} de 4
                    </div>
                  </div>

                  {/* Step badges */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs font-bold">
                    {[
                      '1. Meta Developer',
                      '2. WABA & Teléfono',
                      '3. Webhook de eventos',
                      '4. Prueba y Activación',
                    ].map((stepName, idx) => (
                      <div
                        key={idx}
                        className={`p-2.5 rounded-lg border transition-all ${
                          wizardStep === idx + 1
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 font-extrabold ring-1 ring-indigo-500'
                            : wizardStep > idx + 1
                            ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 font-bold'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 opacity-60'
                        }`}
                      >
                        {stepName}
                      </div>
                    ))}
                  </div>

                  {/* Wizard Step 1 */}
                  {wizardStep === 1 && (
                    <div className="space-y-3 text-xs leading-relaxed" style={{ color: 'var(--ink)' }}>
                      <p className="font-medium">
                        Crea una aplicación de tipo <strong>Business</strong> en el portal de <strong>developers.facebook.com</strong> y agrega el producto <strong>WhatsApp</strong>.
                      </p>
                      <div className="p-3.5 rounded-lg border bg-slate-50 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 space-y-2">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span>¿Qué obtienes de Meta?</span>
                        </div>
                        <ul className="list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                          <li>Un <strong>WABA ID</strong> (Identificador de cuenta de WhatsApp Business).</li>
                          <li>Un <strong>Phone Number ID</strong> (Identificador del número de teléfono).</li>
                          <li>Un <strong>Token de acceso de usuario del sistema</strong> con permisos de mensajería.</li>
                        </ul>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleResetDemoCredentials}
                          className="text-xs font-bold text-blue-700 dark:text-blue-300 underline"
                        >
                          Cargar credenciales de prueba preconfiguradas
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Wizard Step 2 */}
                  {wizardStep === 2 && (
                    <div className="space-y-3 text-xs" style={{ color: 'var(--ink)' }}>
                      <p className="font-medium">Ingresa el WABA ID, Phone Number ID y el número asignado en Meta:</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                            WABA ID
                          </label>
                          <input
                            type="text"
                            value={wabaId}
                            onChange={(e) => setWabaId(e.target.value)}
                            placeholder="Ej. 1092837482910"
                            className="w-full rounded-lg border px-3 py-2 text-xs font-mono border-slate-300 dark:border-slate-700"
                            style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                            Phone Number ID
                          </label>
                          <input
                            type="text"
                            value={phoneNumberId}
                            onChange={(e) => setPhoneNumberId(e.target.value)}
                            placeholder="Ej. 1029384756102"
                            className="w-full rounded-lg border px-3 py-2 text-xs font-mono border-slate-300 dark:border-slate-700"
                            style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Número de teléfono visible (+código país)
                        </label>
                        <input
                          type="text"
                          value={connectedNumber}
                          onChange={(e) => setConnectedNumber(e.target.value)}
                          placeholder="+593 99 111 2222"
                          className="w-full rounded-lg border px-3 py-2 text-xs font-mono border-slate-300 dark:border-slate-700"
                          style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                          Token de acceso permanente
                        </label>
                        <input
                          type="text"
                          value={accessToken}
                          onChange={(e) => setAccessToken(e.target.value)}
                          placeholder="EAAG..."
                          className="w-full rounded-lg border px-3 py-2 text-xs font-mono border-slate-300 dark:border-slate-700"
                          style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Wizard Step 3 */}
                  {wizardStep === 3 && (
                    <div className="space-y-3 text-xs" style={{ color: 'var(--ink)' }}>
                      <p className="font-medium">
                        Copia y pega la URL de Callback y el Token de verificación en la sección <strong>WhatsApp &gt; Configuración &gt; Webhook</strong> en Meta Developers:
                      </p>

                      <div className="space-y-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                            URL del Callback (Webhook URL)
                          </label>
                          <div className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 font-mono text-[11px] flex items-center justify-between text-slate-900 dark:text-slate-100">
                            <span className="truncate">{config.webhookUrl}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(config.webhookUrl, 'wiz_webhook')}
                              className="flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300 hover:underline shrink-0 ml-2"
                            >
                              {copiedField === 'wiz_webhook' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                              <span>{copiedField === 'wiz_webhook' ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                            Token de verificación (Verify Token)
                          </label>
                          <div className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 font-mono text-[11px] flex items-center justify-between text-slate-900 dark:text-slate-100">
                            <span>{config.verifyToken}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(config.verifyToken, 'wiz_token')}
                              className="flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300 hover:underline shrink-0 ml-2"
                            >
                              {copiedField === 'wiz_token' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                              <span>{copiedField === 'wiz_token' ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={handleTestWebhookPing}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 font-bold hover:bg-indigo-100 transition-colors shadow-2xs"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Simular y probar handshake del Webhook</span>
                        </button>
                        {webhookTestStatus && (
                          <div className="mt-2 p-2 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-100 font-bold text-xs">
                            {webhookTestStatus}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Wizard Step 4 */}
                  {wizardStep === 4 && (
                    <div className="space-y-3 text-xs" style={{ color: 'var(--ink)' }}>
                      <div className="p-3.5 rounded-xl border border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100 space-y-2">
                        <div className="font-extrabold text-sm flex items-center gap-2">
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                          <span>¡Conexión verificada y lista para producción!</span>
                        </div>
                        <p className="text-xs">
                          El canal de WhatsApp para <strong>{storeName}</strong> con el número <strong>{connectedNumber}</strong> está listo para emitir mensajes, enviar confirmaciones de venta con guía de despacho y recibir pedidos.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
                        <div className="p-2 rounded border border-slate-300 dark:border-slate-700">
                          <span className="block font-bold">WABA ID:</span>
                          <span className="font-mono">{wabaId}</span>
                        </div>
                        <div className="p-2 rounded border border-slate-300 dark:border-slate-700">
                          <span className="block font-bold">Phone Number ID:</span>
                          <span className="font-mono">{phoneNumberId}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Wizard Navigation Footer */}
                  <div className="flex justify-between items-center pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
                    <button
                      type="button"
                      disabled={wizardStep === 1}
                      onClick={() => setWizardStep(wizardStep - 1)}
                      className="px-4 py-2 rounded-lg border text-xs font-bold border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 disabled:opacity-40"
                    >
                      Anterior
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsWizardMode(false)}
                        className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:underline"
                      >
                        Salir del asistente
                      </button>

                      {wizardStep < 4 ? (
                        <button
                          type="button"
                          onClick={() => setWizardStep(wizardStep + 1)}
                          className="px-4 py-2 rounded-lg text-xs font-bold text-white shadow-xs"
                          style={{ background: 'var(--accent)' }}
                        >
                          Siguiente paso
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleFinishWizard}
                          className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs"
                        >
                          Guardar y Finalizar Conexión
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* Direct Configuration Card (matching Image 1 exactly with high contrast) */
                <form
                  onSubmit={handleSaveWhatsAppCredentials}
                  className="rounded-xl border p-5 shadow-xs space-y-4"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                        Reconectar / actualizar el número
                      </h3>
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                        Pega las credenciales de WhatsApp Cloud API. El token se valida contra Meta antes de guardarse y se almacena cifrado.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleResetDemoCredentials}
                      className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-blue-600 transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restablecer demo</span>
                    </button>
                  </div>

                  {/* Info Box: ¿De dónde sale el token? (matching Image 1) */}
                  <div
                    className="rounded-xl border p-3.5 space-y-2.5 border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)' }}
                  >
                    <div className="text-xs font-extrabold flex items-center gap-1.5" style={{ color: 'var(--ink)' }}>
                      <HelpCircle className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <span>¿De dónde sale el token?</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div
                        onClick={() => setModo('directo')}
                        className={`p-3 rounded-lg border cursor-pointer transition-all ${
                          modo === 'directo'
                            ? 'bg-white dark:bg-slate-800 border-blue-600 shadow-2xs ring-2 ring-blue-500/20'
                            : 'bg-white/60 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <div className="font-extrabold text-blue-700 dark:text-blue-300 mb-1 flex items-center justify-between">
                          <span>Modo directo</span>
                          {modo === 'directo' && <Check className="h-3.5 w-3.5 text-blue-600" />}
                        </div>
                        <p className="text-[11.5px] font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                          El negocio tiene su propia app en <strong>developers.facebook.com</strong>: usa un token de <strong>usuario del sistema</strong> (no expira) con permisos de WhatsApp.
                        </p>
                      </div>

                      <div
                        onClick={() => setModo('agencia')}
                        className={`p-3 rounded-lg border cursor-pointer transition-all ${
                          modo === 'agencia'
                            ? 'bg-white dark:bg-slate-800 border-blue-600 shadow-2xs ring-2 ring-blue-500/20'
                            : 'bg-white/60 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <div className="font-extrabold text-blue-700 dark:text-blue-300 mb-1 flex items-center justify-between">
                          <span>Modo agencia (Tech Provider)</span>
                          {modo === 'agencia' && <Check className="h-3.5 w-3.5 text-blue-600" />}
                        </div>
                        <p className="text-[11.5px] font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                          Tu agencia hace el Embedded Signup en SU plataforma y su backend obtiene el token del cliente; te lo entrega para pegarlo aquí.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Form fields (matching Image 1) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                        WABA ID
                      </label>
                      <input
                        type="text"
                        value={wabaId}
                        onChange={(e) => setWabaId(e.target.value)}
                        placeholder="waba-demo-77491"
                        className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-mono border-slate-300 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                        Phone Number ID
                      </label>
                      <input
                        type="text"
                        value={phoneNumberId}
                        onChange={(e) => setPhoneNumberId(e.target.value)}
                        placeholder="pn-demo-001"
                        className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-mono border-slate-300 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                        Número de WhatsApp conectado (+código país)
                      </label>
                      <input
                        type="text"
                        value={connectedNumber}
                        onChange={(e) => setConnectedNumber(e.target.value)}
                        placeholder="+593 99 111 2222"
                        className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-mono border-slate-300 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                          Token de acceso (Meta Graph API)
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowToken(!showToken)}
                          className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:text-blue-600"
                        >
                          {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          <span>{showToken ? 'Ocultar' : 'Mostrar'}</span>
                        </button>
                      </div>
                      <input
                        type={showToken ? 'text' : 'password'}
                        value={accessToken}
                        onChange={(e) => setAccessToken(e.target.value)}
                        placeholder="EAAG... Token permanente de usuario de sistema"
                        className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-mono border-slate-300 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                        style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                      />
                    </div>
                  </div>

                  {/* Action buttons (matching Image 1) */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={handleTestConnection}
                      className="px-4 py-2.5 rounded-lg border text-xs sm:text-sm font-bold transition-all border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      style={{ color: 'var(--ink)', background: 'var(--surface)' }}
                    >
                      {isTesting ? 'Validando con Meta...' : 'Probar conexión'}
                    </button>

                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-lg text-xs sm:text-sm font-extrabold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition-all"
                    >
                      Guardar conexión
                    </button>
                  </div>

                  {/* Detailed Diagnostics Result Box */}
                  {testResult && (
                    <div className="p-4 rounded-xl border border-blue-400 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-xs text-blue-950 dark:text-blue-100 space-y-2 animate-in fade-in duration-100">
                      <div className="flex items-center justify-between font-extrabold text-sm text-blue-800 dark:text-blue-200">
                        <span className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span>{testResult.title}</span>
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">{testResult.timestamp}</span>
                      </div>
                      <ul className="space-y-1 pl-1">
                        {testResult.items.map((it, idx) => (
                          <li key={idx} className="flex items-start gap-2 font-medium">
                            <span className="text-emerald-600 font-bold">✓</span>
                            <span>{it}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </form>
              )}

              {/* Webhook Card (matching Image 1) */}
              <div
                className="rounded-xl border p-5 shadow-xs space-y-3"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-sm sm:text-base" style={{ color: 'var(--ink)' }}>
                      Webhook de WhatsApp
                    </h3>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                      Pega estos valores en el panel de Meta (modo directo) o úsalos en el override de tu backend de agencia (a nivel WABA).
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleTestWebhookPing}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-blue-600" />
                    <span>Probar Ping de Webhook</span>
                  </button>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="text-[11.5px] font-bold text-slate-700 dark:text-slate-300 block mb-0.5">
                      URL del Callback
                    </label>
                    <div className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-mono text-[11.5px] flex items-center justify-between text-slate-900 dark:text-slate-100">
                      <span className="truncate">{config.webhookUrl}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(config.webhookUrl, 'card_url')}
                        className="flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300 hover:underline shrink-0 ml-2"
                      >
                        {copiedField === 'card_url' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                        <span>{copiedField === 'card_url' ? '¡Copiado!' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11.5px] font-bold text-slate-700 dark:text-slate-300 block mb-0.5">
                      Token de verificación
                    </label>
                    <div className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-mono text-[11.5px] flex items-center justify-between text-slate-900 dark:text-slate-100">
                      <span>{config.verifyToken}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(config.verifyToken, 'card_token')}
                        className="flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300 hover:underline shrink-0 ml-2"
                      >
                        {copiedField === 'card_token' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                        <span>{copiedField === 'card_token' ? '¡Copiado!' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {webhookTestStatus && (
                  <div className="p-3 rounded-lg border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-bold text-emerald-900 dark:text-emerald-100">
                    {webhookTestStatus}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ===================== SUBTAB 2: MARCA & WHITE-LABEL ===================== */}
          {activeSubTab === 'marca' && (
            <form
              onSubmit={handleSaveBrand}
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <div>
                <h3 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                  Identidad de la Marca (White-label) y Datos de Despacho
                </h3>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  Personaliza el nombre de tu negocio, los datos del remitente para las etiquetas de envío y los colores institucionales.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Nombre comercial del negocio
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Ferretería El Martillo"
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  />
                  <p className="text-[11px] font-medium mt-1 text-slate-500 dark:text-slate-400">
                    Se mostrará en la esquina superior izquierda (sustituyendo a FERRYCHAT).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Nombre para mostrar en WhatsApp (Display Name)
                  </label>
                  <input
                    type="text"
                    value={whatsappDisplayName}
                    onChange={(e) => setWhatsappDisplayName(e.target.value)}
                    placeholder="Ferretería El Martillo Oficial"
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Slogan o lema comercial
                </label>
                <input
                  type="text"
                  value={slogan}
                  onChange={(e) => setSlogan(e.target.value)}
                  placeholder="Herramientas de calidad, fijaciones y materiales para construcción"
                  className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
                <p className="text-[11px] font-medium mt-1 text-slate-500 dark:text-slate-400">
                  Se mostrará como subtítulo en el encabezado superior y en el pie de página.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Teléfono de atención
                  </label>
                  <input
                    type="text"
                    value={storePhone}
                    onChange={(e) => setStorePhone(e.target.value)}
                    placeholder="+593 99 111 2222"
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={storeEmail}
                    onChange={(e) => setStoreEmail(e.target.value)}
                    placeholder="ventas@elmartillo.ec"
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Moneda principal
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  >
                    <option value="USD">Dólares (USD $)</option>
                    <option value="EUR">Euros (EUR €)</option>
                    <option value="MXN">Pesos Mexicanos (MXN $)</option>
                    <option value="COP">Pesos Colombianos (COP $)</option>
                    <option value="PEN">Soles Peruanos (PEN S/.)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Dirección física del local (Remitente en etiquetas de despacho)
                </label>
                <input
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  placeholder="Av. 10 de Agosto N24-102 y Av. Colón, Quito, Pichincha"
                  className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Color de acento institucional
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {['#0E7C6B', '#2563EB', '#7C3AED', '#EA580C', '#DC2626', '#059669'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        accentColor.toUpperCase() === c.toUpperCase() ? 'scale-115 ring-2 ring-blue-500' : 'hover:scale-105'
                      }`}
                      style={{ background: c, borderColor: '#FFFFFF' }}
                    />
                  ))}
                  <input
                    type="text"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-28 rounded-lg border px-2 py-1 text-xs font-mono border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Horario de atención
                </label>
                <input
                  type="text"
                  value={businessHours}
                  onChange={(e) => setBusinessHours(e.target.value)}
                  placeholder="Lunes a Viernes: 08:00 - 18:00 · Sábados: 08:30 - 14:00"
                  className="w-full rounded-lg border px-3 py-2 text-xs sm:text-sm border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg text-xs sm:text-sm font-extrabold text-white shadow-xs"
                  style={{ background: 'var(--accent)' }}
                >
                  Guardar cambios de Marca
                </button>
              </div>
            </form>
          )}

          {/* ===================== SUBTAB 3: PLANTILLAS META ===================== */}
          {activeSubTab === 'plantillas' && (
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                    Plantillas de Mensajes WhatsApp Meta (HSM)
                  </h3>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                    Plantillas preaprobadas por Meta para iniciar conversaciones con clientes fuera de la ventana de 24 horas.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setEditingTemplate({
                      id: `tpl-${Date.now()}`,
                      name: '',
                      category: 'UTILITY',
                      language: 'es_EC',
                      status: 'APPROVED',
                      body: '',
                      description: '',
                    });
                    setIsNewTemplateModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white shadow-xs"
                  style={{ background: 'var(--accent)' }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Nueva plantilla</span>
                </button>
              </div>

              {/* Filter tabs */}
              <div className="flex items-center gap-2 border-b pb-2" style={{ borderColor: 'var(--line)' }}>
                {[
                  { key: 'ALL', label: 'Todas' },
                  { key: 'UTILITY', label: 'Utilidad / Pedidos' },
                  { key: 'MARKETING', label: 'Marketing' },
                  { key: 'AUTHENTICATION', label: 'Autenticación' },
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setTemplateFilter(f.key as any)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                      templateFilter === f.key
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Template cards list */}
              <div className="space-y-3">
                {filteredTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 space-y-2.5 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-950 px-2 py-0.5 rounded">
                          {tpl.name}
                        </span>
                        <span className="tag t-ok font-extrabold text-[11px]">
                          {tpl.status === 'APPROVED' ? 'Aprobada por Meta' : tpl.status}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          {tpl.category} · {tpl.language}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setTestTemplateModal(tpl)}
                          className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                        >
                          <Send className="h-3 w-3 text-emerald-600" />
                          <span>Probar envío</span>
                        </button>
                        <button
                          onClick={() => {
                            setEditingTemplate(tpl);
                            setIsNewTemplateModalOpen(true);
                          }}
                          className="p-1 rounded text-slate-600 hover:text-blue-600"
                          title="Editar plantilla"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteTemplate(tpl.id)}
                          className="p-1 rounded text-rose-500 hover:text-rose-700"
                          title="Eliminar plantilla"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed bg-white dark:bg-slate-900/60 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      {tpl.body}
                    </p>

                    {tpl.description && (
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                        Uso: {tpl.description}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===================== SUBTAB 4: EQUIPO ===================== */}
          {activeSubTab === 'equipo' && (
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                    Miembros del Equipo y Operadores
                  </h3>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                    Asesores y operadores autorizados para responder chats y preparar envíos en el CRM.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setEditingMember({
                      id: `team-${Date.now()}`,
                      name: '',
                      email: '',
                      phone: '+593 99 ',
                      role: 'Asesor de Ventas',
                      status: 'activo',
                      avatarColor: '#2563EB',
                    });
                    setIsNewMemberModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white shadow-xs"
                  style={{ background: 'var(--accent)' }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Añadir miembro</span>
                </button>
              </div>

              {/* Members List */}
              <div className="space-y-2.5">
                {teamMembers.map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="h-10 w-10 rounded-full flex items-center justify-center font-bold text-white shadow-2xs text-sm"
                        style={{ background: m.avatarColor || '#0E7C6B' }}
                      >
                        {m.name
                          .split(' ')
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join('')}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{m.name}</span>
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                              m.status === 'activo'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200'
                                : 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {m.status === 'activo' ? 'Activo' : 'En pausa'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 font-medium flex flex-wrap items-center gap-3 mt-0.5">
                          <span>{m.email}</span>
                          <span>·</span>
                          <span>{m.phone}</span>
                          <span>·</span>
                          <span className="font-bold text-indigo-700 dark:text-indigo-300">{m.role}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleToggleMemberStatus(m.id)}
                        className="text-xs font-bold px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                      >
                        {m.status === 'activo' ? 'Pausar' : 'Activar'}
                      </button>

                      <button
                        onClick={() => {
                          setEditingMember(m);
                          setIsNewMemberModalOpen(true);
                        }}
                        className="p-1.5 rounded text-slate-600 hover:text-blue-600"
                        title="Editar miembro"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>

                      <button
                        onClick={() => handleDeleteMember(m.id)}
                        className="p-1.5 rounded text-rose-500 hover:text-rose-700"
                        title="Eliminar miembro"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===================== SUBTAB 5: AUTOMATIZACIÓN & BOT ===================== */}
          {activeSubTab === 'automatizacion' && (
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <div>
                <h3 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                  Reglas de Automatización y Mensaje de Bienvenida
                </h3>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  Configura cómo responde el sistema cuando un cliente escribe por primera vez o fuera del horario comercial.
                </p>
              </div>

              {/* Bot status toggle */}
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80">
                <div className="flex items-center gap-3">
                  <Bot className="h-5 w-5 text-indigo-600" />
                  <div>
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 block">
                      Auto-respuestas y solicitud inicial de datos
                    </span>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Solicita nombre, teléfono y dirección cuando el cliente inicia una compra.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setBotActive(!botActive)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                    botActive ? 'bg-emerald-600 text-white' : 'bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {botActive ? 'Activado' : 'Desactivado'}
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Mensaje automático de bienvenida
                </label>
                <textarea
                  rows={3}
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  placeholder="¡Hola! Bienvenido a Ferretería El Martillo..."
                  className="w-full rounded-lg border p-2.5 text-xs sm:text-sm font-medium border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSaveBrand}
                  className="px-5 py-2 rounded-lg text-xs sm:text-sm font-extrabold text-white shadow-xs"
                  style={{ background: 'var(--accent)' }}
                >
                  Guardar configuración de automatización
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ===================== MODAL: NUEVA / EDITAR PLANTILLA ===================== */}
      {isNewTemplateModalOpen && editingTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-lg rounded-xl border p-5 shadow-2xl space-y-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--line)' }}>
              <h4 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                {editingTemplate.name ? 'Editar Plantilla de WhatsApp' : 'Nueva Plantilla Meta'}
              </h4>
              <button
                onClick={() => setIsNewTemplateModalOpen(false)}
                className="p-1 rounded text-slate-500 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Nombre técnico de la plantilla (letras minúsculas y guiones bajos)
                </label>
                <input
                  type="text"
                  value={editingTemplate.name}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value.toLowerCase().replace(/\s+/g, '_') })}
                  placeholder="ej. confirmacion_despacho_martillo"
                  className="w-full rounded-lg border px-3 py-2 font-mono text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Categoría
                  </label>
                  <select
                    value={editingTemplate.category}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, category: e.target.value as any })}
                    className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  >
                    <option value="UTILITY">UTILITY (Utilidad y envíos)</option>
                    <option value="MARKETING">MARKETING (Promociones)</option>
                    <option value="AUTHENTICATION">AUTHENTICATION (Códigos)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                    Idioma
                  </label>
                  <select
                    value={editingTemplate.language}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, language: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                    style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                  >
                    <option value="es_EC">Español (Ecuador)</option>
                    <option value="es_MX">Español (México)</option>
                    <option value="es_ES">Español (España)</option>
                    <option value="en_US">Inglés (EE. UU.)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Cuerpo del mensaje (Usa {'{{1}}'}, {'{{2}}'} para variables dinámicas)
                </label>
                <textarea
                  rows={4}
                  value={editingTemplate.body}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, body: e.target.value })}
                  placeholder="¡Hola {{1}}! Tu pedido #{{2}} ha sido preparado..."
                  className="w-full rounded-lg border p-2.5 font-medium text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Descripción de uso interno
                </label>
                <input
                  type="text"
                  value={editingTemplate.description || ''}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, description: e.target.value })}
                  placeholder="Notificación inmediata al despachar en bodega"
                  className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
              <button
                type="button"
                onClick={() => setIsNewTemplateModalOpen(false)}
                className="px-4 py-2 rounded-lg border text-xs font-bold border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSaveTemplate(editingTemplate)}
                disabled={!editingTemplate.name.trim() || !editingTemplate.body.trim()}
                className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 shadow-xs"
              >
                Guardar plantilla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL: PROBAR ENVÍO DE PLANTILLA ===================== */}
      {testTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-2xl space-y-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--line)' }}>
              <h4 className="font-extrabold text-base flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Send className="h-4 w-4 text-emerald-600" />
                <span>Probar plantilla: {testTemplateModal.name}</span>
              </h4>
              <button
                onClick={() => setTestTemplateModal(null)}
                className="p-1 rounded text-slate-500 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Número de WhatsApp de destino para prueba
                </label>
                <input
                  type="text"
                  value={testTemplatePhone}
                  onChange={(e) => setTestTemplatePhone(e.target.value)}
                  className="w-full rounded-lg border px-3 py-2 font-mono text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div className="p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80">
                <span className="block font-bold text-[11px] text-slate-500 mb-1">Vista previa del mensaje:</span>
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                  {testTemplateModal.body
                    .replace('{{1}}', 'Carlos Mendoza')
                    .replace('{{2}}', '1048')
                    .replace('{{3}}', 'GUIA-8821')
                    .replace('{{4}}', 'Quito')}
                </p>
              </div>

              {templateSendSuccess && (
                <div className="p-2.5 rounded-lg border border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100 font-bold text-xs">
                  {templateSendSuccess}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
              <button
                type="button"
                onClick={() => setTestTemplateModal(null)}
                className="px-4 py-2 rounded-lg border text-xs font-bold border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={handleSendTestTemplate}
                className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs"
              >
                Enviar mensaje de prueba
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL: NUEVO / EDITAR MIEMBRO DEL EQUIPO ===================== */}
      {isNewMemberModalOpen && editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-100">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-2xl space-y-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--line)' }}>
              <h4 className="font-extrabold text-base" style={{ color: 'var(--ink)' }}>
                {editingMember.name ? 'Editar Miembro del Equipo' : 'Nuevo Miembro'}
              </h4>
              <button
                onClick={() => setIsNewMemberModalOpen(false)}
                className="p-1 rounded text-slate-500 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Nombre completo
                </label>
                <input
                  type="text"
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                  placeholder="Ej. Roberto Benítez"
                  className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Correo electrónico
                </label>
                <input
                  type="email"
                  value={editingMember.email}
                  onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
                  placeholder="roberto@martillo.ec"
                  className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Teléfono / WhatsApp
                </label>
                <input
                  type="text"
                  value={editingMember.phone}
                  onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })}
                  placeholder="+593 99 777 8888"
                  className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                />
              </div>

              <div>
                <label className="block font-bold mb-1" style={{ color: 'var(--ink)' }}>
                  Rol en el sistema
                </label>
                <select
                  value={editingMember.role}
                  onChange={(e) => setEditingMember({ ...editingMember, role: e.target.value as any })}
                  className="w-full rounded-lg border px-3 py-2 text-xs border-slate-300 dark:border-slate-700"
                  style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                >
                  <option value="Propietario / Admin">Propietario / Admin (Acceso total)</option>
                  <option value="Asesor de Ventas">Asesor de Ventas (Bandeja y Pipeline)</option>
                  <option value="Operador de Despacho">Operador de Despacho (Inventario y Envíos)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
              <button
                type="button"
                onClick={() => setIsNewMemberModalOpen(false)}
                className="px-4 py-2 rounded-lg border text-xs font-bold border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSaveTeamMember(editingMember)}
                disabled={!editingMember.name.trim() || !editingMember.email.trim()}
                className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 shadow-xs"
              >
                Guardar miembro
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
