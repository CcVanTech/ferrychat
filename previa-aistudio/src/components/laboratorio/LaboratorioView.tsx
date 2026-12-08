import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FlaskConical,
  CheckCircle2,
  Users,
  Send,
  Plus,
  Edit2,
  Trash2,
  X,
  Save,
  CheckSquare,
  Square,
  MessageSquare,
  UserPlus,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  Contacto,
  MensajeMasivo,
  ClasificacionCliente,
  OpcionLaboratorio,
  ColorOpcionLab,
} from '@/types';
import { personalizeMessageTemplate } from '@/lib/storage';

interface LaboratorioViewProps {
  contactos: Contacto[];
  mensajesMasivos: MensajeMasivo[];
  opcionesLab: OpcionLaboratorio[];
  onAddOpcionLab: (opcion: Omit<OpcionLaboratorio, 'key'> & { key?: string }) => void;
  onUpdateOpcionLab: (opcion: OpcionLaboratorio) => void;
  onDeleteOpcionLab: (key: string) => void;
  onSendBulkMessage: (
    segmento: ClasificacionCliente | 'todos',
    titulo: string,
    mensaje: string,
    recipientIds: string[]
  ) => { sentCount: number; createdConversationsCount: number };
  onUpdateContactoClasificacion: (contactoId: string, clasificacion: ClasificacionCliente) => void;
  onNavigateToBandeja: () => void;
}

const COLOR_OPTIONS: Array<{ value: ColorOpcionLab; label: string; dotClass: string }> = [
  { value: 'emerald', label: 'Esmeralda', dotClass: 'bg-emerald-500' },
  { value: 'sky', label: 'Azul cielo', dotClass: 'bg-sky-500' },
  { value: 'indigo', label: 'Índigo', dotClass: 'bg-indigo-500' },
  { value: 'purple', label: 'Púrpura', dotClass: 'bg-purple-500' },
  { value: 'amber', label: 'Ámbar', dotClass: 'bg-amber-500' },
  { value: 'rose', label: 'Rosa', dotClass: 'bg-rose-500' },
  { value: 'teal', label: 'Verde azulado', dotClass: 'bg-teal-500' },
  { value: 'slate', label: 'Gris neutro', dotClass: 'bg-slate-500' },
];

const VARIABLES_DISPONIBLES = [
  { token: '{nombre}', label: 'Nombre completo' },
  { token: '{primer_nombre}', label: 'Primer nombre' },
  { token: '{ciudad}', label: 'Ciudad' },
  { token: '{seccion}', label: 'Sección' },
];

export const LaboratorioView: React.FC<LaboratorioViewProps> = ({
  contactos,
  mensajesMasivos,
  opcionesLab,
  onAddOpcionLab,
  onUpdateOpcionLab,
  onDeleteOpcionLab,
  onSendBulkMessage,
  onUpdateContactoClasificacion,
  onNavigateToBandeja,
}) => {
  // Active segment filter ('todos' or section key)
  const [selectedSegment, setSelectedSegment] = useState<ClasificacionCliente | 'todos'>(
    opcionesLab[0]?.key || 'todos'
  );
  const [clientSearch, setClientSearch] = useState('');
  const [assignCandidateId, setAssignCandidateId] = useState('');

  // Selected recipients for personalized bulk send
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [previewClientId, setPreviewClientId] = useState<string>('');

  // Campaign composer state
  const [bulkTitle, setBulkTitle] = useState('Seguimiento personalizado de promociones');
  const [bulkMessage, setBulkMessage] = useState(
    '¡Hola {primer_nombre}! Como parte de nuestra sección {seccion}, tenemos precios especiales esta semana en {ciudad}. Responde este mensaje si deseas asesoría o cotización directa.'
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Delivery confirmation banner
  const [sendResultBanner, setSendResultBanner] = useState<{
    sentCount: number;
    createdConversationsCount: number;
  } | null>(null);

  // History expand state
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // Create / Edit Section Modal state
  const [isOptionModalOpen, setIsOptionModalOpen] = useState(false);
  const [editingOption, setEditingOption] = useState<OpcionLaboratorio | null>(null);
  const [optLabel, setOptLabel] = useState('');
  const [optDesc, setOptDesc] = useState('');
  const [optColor, setOptColor] = useState<ColorOpcionLab>('indigo');

  // Delete confirmation
  const [optionToDelete, setOptionToDelete] = useState<OpcionLaboratorio | null>(null);

  const selectedSectionObj = useMemo(
    () => opcionesLab.find((o) => o.key === selectedSegment) || null,
    [opcionesLab, selectedSegment]
  );

  // Contacts belonging to the active section
  const sectionContacts = useMemo(() => {
    const base =
      selectedSegment === 'todos'
        ? contactos
        : contactos.filter((c) => c.clasificacion === selectedSegment);

    const q = clientSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        (c.telefono || '').toLowerCase().includes(q) ||
        (c.ciudad || '').toLowerCase().includes(q)
    );
  }, [contactos, selectedSegment, clientSearch]);

  // Contacts in other sections available to move into the selected section
  const otherSectionContacts = useMemo(() => {
    if (selectedSegment === 'todos') return [];
    return contactos.filter((c) => c.clasificacion !== selectedSegment);
  }, [contactos, selectedSegment]);

  // Auto-sync checked recipients when changing segment or adding/moving contacts
  useEffect(() => {
    const baseIds = (
      selectedSegment === 'todos'
        ? contactos
        : contactos.filter((c) => c.clasificacion === selectedSegment)
    ).map((c) => c.id);
    setSelectedRecipientIds(baseIds);
    setAssignCandidateId('');
  }, [selectedSegment, contactos]);

  // Ensure preview client stays valid among checked recipients (or section contacts)
  const selectedRecipients = useMemo(
    () => contactos.filter((c) => selectedRecipientIds.includes(c.id)),
    [contactos, selectedRecipientIds]
  );

  useEffect(() => {
    if (selectedRecipients.length > 0) {
      if (!selectedRecipients.some((c) => c.id === previewClientId)) {
        setPreviewClientId(selectedRecipients[0].id);
      }
    } else if (sectionContacts.length > 0) {
      setPreviewClientId(sectionContacts[0].id);
    } else {
      setPreviewClientId('');
    }
  }, [selectedRecipients, sectionContacts, previewClientId]);

  const previewContact = useMemo(
    () =>
      selectedRecipients.find((c) => c.id === previewClientId) ||
      sectionContacts[0] ||
      null,
    [selectedRecipients, sectionContacts, previewClientId]
  );

  const renderedPreviewText = useMemo(() => {
    if (!previewContact) return bulkMessage;
    const secLabel =
      opcionesLab.find((o) => o.key === previewContact.clasificacion)?.label ||
      selectedSectionObj?.label ||
      'General';
    return personalizeMessageTemplate(bulkMessage, previewContact, secLabel);
  }, [previewContact, bulkMessage, opcionesLab, selectedSectionObj]);

  const getColorDotClass = (color?: string) => {
    return COLOR_OPTIONS.find((c) => c.value === color)?.dotClass || 'bg-indigo-500';
  };

  const getSectionLabel = (key?: string) => {
    if (!key || key === 'todos') return 'Todos los clientes';
    return opcionesLab.find((o) => o.key === key)?.label || key;
  };

  const handleToggleRecipient = (id: string) => {
    setSelectedRecipientIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllInSection = () => {
    setSelectedRecipientIds(sectionContacts.map((c) => c.id));
  };

  const handleDeselectAllInSection = () => {
    setSelectedRecipientIds([]);
  };

  const handleAssignClientToSection = () => {
    if (!assignCandidateId || selectedSegment === 'todos') return;
    onUpdateContactoClasificacion(assignCandidateId, selectedSegment);
    setAssignCandidateId('');
  };

  const handleInsertVariable = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBulkMessage((prev) => `${prev}${prev.endsWith(' ') || prev === '' ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? bulkMessage.length;
    const end = el.selectionEnd ?? bulkMessage.length;
    const updated = bulkMessage.slice(0, start) + token + bulkMessage.slice(end);
    setBulkMessage(updated);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleOpenCreateOption = () => {
    setEditingOption(null);
    setOptLabel('');
    setOptDesc('');
    setOptColor('indigo');
    setIsOptionModalOpen(true);
  };

  const handleOpenEditOption = (op: OpcionLaboratorio) => {
    setEditingOption(op);
    setOptLabel(op.label);
    setOptDesc(op.desc);
    setOptColor((op.color as ColorOpcionLab) || 'indigo');
    setIsOptionModalOpen(true);
  };

  const handleSaveOption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!optLabel.trim()) return;

    const payload = {
      label: optLabel.trim(),
      desc: optDesc.trim() || 'Sección personalizada para segmentación de clientes.',
      color: optColor,
    };

    if (editingOption) {
      onUpdateOpcionLab({
        ...editingOption,
        ...payload,
      });
    } else {
      onAddOpcionLab(payload);
    }
    setIsOptionModalOpen(false);
  };

  const handleConfirmDeleteOption = () => {
    if (!optionToDelete) return;
    if (selectedSegment === optionToDelete.key) {
      setSelectedSegment('todos');
    }
    onDeleteOpcionLab(optionToDelete.key);
    setOptionToDelete(null);
  };

  const handleSendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkMessage.trim() || selectedRecipientIds.length === 0) return;

    const result = onSendBulkMessage(
      selectedSegment,
      bulkTitle,
      bulkMessage,
      selectedRecipientIds
    );
    setSendResultBanner(result);
  };

  return (
    <section className="max-w-7xl mx-auto py-5 px-4 sm:px-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
            <FlaskConical className="h-5 w-5" style={{ color: 'var(--accent)' }} />
            <span>Laboratorio de Segmentación</span>
          </h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
            Secciona a tus clientes y envía mensajes masivos personalizados directamente a su chat de Bandeja.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateOption}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          style={{ background: 'var(--accent)' }}
        >
          <Plus className="h-4 w-4" />
          <span>Nueva sección</span>
        </button>
      </div>

      {/* Main Two-Column Segmentation & Personalized Messaging Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (5 cols): Client Sections + Clients inside the Selected Section */}
        <div className="lg:col-span-5 space-y-4">
          {/* Card 1: Sections List */}
          <div
            className="rounded-xl border p-4 sm:p-5 space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm sm:text-base flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                  <Users className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                  <span>Secciones de clientes</span>
                </h3>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Elige una sección para ver sus clientes y enviarles mensajes.
                </p>
              </div>
              <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--muted)' }}>
                {opcionesLab.length} secciones
              </span>
            </div>

            <div className="space-y-2 max-h-[330px] overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => setSelectedSegment('todos')}
                className="w-full text-left px-3 py-2.5 rounded-lg border transition-colors flex items-center justify-between cursor-pointer"
                style={{
                  background: selectedSegment === 'todos' ? 'rgba(13, 148, 136, 0.08)' : 'var(--bg)',
                  borderColor: selectedSegment === 'todos' ? 'var(--accent)' : 'var(--line)',
                }}
              >
                <span className="font-bold text-xs" style={{ color: 'var(--ink)' }}>
                  Todos los clientes
                </span>
                <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                  {contactos.length}
                </span>
              </button>

              {opcionesLab.map((op) => {
                const count = contactos.filter((c) => c.clasificacion === op.key).length;
                const isSelected = selectedSegment === op.key;

                return (
                  <div
                    key={op.key}
                    className="w-full rounded-lg border transition-colors flex items-center justify-between p-2.5 gap-2"
                    style={{
                      background: isSelected ? 'rgba(13, 148, 136, 0.08)' : 'var(--bg)',
                      borderColor: isSelected ? 'var(--accent)' : 'var(--line)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSegment(op.key)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${getColorDotClass(op.color)}`} />
                        <span className="font-bold text-xs truncate" style={{ color: 'var(--ink)' }}>
                          {op.label}
                        </span>
                      </div>
                      <p className="text-[11px] line-clamp-1 mt-0.5" style={{ color: 'var(--muted)' }}>
                        {op.desc}
                      </p>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="text-xs font-bold tabular-nums px-1.5"
                        style={{ color: count > 0 ? 'var(--accent)' : 'var(--muted)' }}
                      >
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenEditOption(op)}
                        title="Modificar sección"
                        className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                        style={{ color: 'var(--muted)' }}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      {opcionesLab.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOptionToDelete(op)}
                          title="Eliminar sección"
                          className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 2: Clients Inside Selected Section + Quick Assignment */}
          <div
            className="rounded-xl border p-4 sm:p-5 space-y-3"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm" style={{ color: 'var(--ink)' }}>
                  Clientes en: {getSectionLabel(selectedSegment)}
                </h3>
                <p className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                  {selectedRecipientIds.length} de {sectionContacts.length} marcados para envío
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAllInSection}
                  className="inline-flex items-center gap-1 font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
                  style={{ color: 'var(--accent)' }}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>Todos</span>
                </button>
                <span style={{ color: 'var(--muted)' }}>·</span>
                <button
                  type="button"
                  onClick={handleDeselectAllInSection}
                  className="inline-flex items-center gap-1 font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
                  style={{ color: 'var(--muted)' }}
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Ninguno</span>
                </button>
              </div>
            </div>

            {/* Search filter */}
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Buscar cliente por nombre, teléfono o ciudad..."
                className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs focus:outline-hidden"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              />
            </div>

            {/* Quick Assign another contact into this section */}
            {selectedSegment !== 'todos' && otherSectionContacts.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  value={assignCandidateId}
                  onChange={(e) => setAssignCandidateId(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  <option value="">+ Agregar otro cliente a esta sección...</option>
                  {otherSectionContacts.map((oc) => (
                    <option key={oc.id} value={oc.id}>
                      {oc.nombre} ({getSectionLabel(oc.clasificacion)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!assignCandidateId}
                  onClick={handleAssignClientToSection}
                  className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                  style={{ background: 'var(--accent)' }}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Mover aquí</span>
                </button>
              </div>
            )}

            {/* Client Checklist with Section Re-assignment Dropdown */}
            <div className="divide-y max-h-[300px] overflow-y-auto pr-1" style={{ borderColor: 'var(--line)' }}>
              {sectionContacts.length === 0 ? (
                <div className="py-6 text-center text-xs" style={{ color: 'var(--muted)' }}>
                  No hay clientes en esta sección todavía. Usa el selector de arriba para asignar clientes aquí.
                </div>
              ) : (
                sectionContacts.map((c) => {
                  const checked = selectedRecipientIds.includes(c.id);
                  return (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                      <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleRecipient(c.id)}
                          className="mt-0.5 h-4 w-4 rounded accent-emerald-600 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate" style={{ color: 'var(--ink)' }}>
                            {c.nombre}
                          </div>
                          <div className="text-[11px] truncate tabular-nums" style={{ color: 'var(--muted)' }}>
                            {c.telefono}{c.ciudad ? ` · ${c.ciudad}` : ''}
                          </div>
                        </div>
                      </label>

                      <select
                        value={c.clasificacion || opcionesLab[0]?.key || 'general'}
                        onChange={(e) => onUpdateContactoClasificacion(c.id, e.target.value)}
                        title="Cambiar sección del cliente"
                        className="rounded-md border px-2 py-1 text-[11px] font-medium max-w-[140px] focus:outline-hidden shrink-0"
                        style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                      >
                        {opcionesLab.map((op) => (
                          <option key={op.key} value={op.key}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Personalized Bulk Message Composer + Live Per-Client Preview + History */}
        <div
          className="lg:col-span-7 rounded-xl border p-4 sm:p-5 space-y-4"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div>
            <h3 className="font-bold text-base flex items-center gap-2" style={{ color: 'var(--ink)' }}>
              <Send className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <span>Mensaje Masivo Personalizado</span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
              Cada cliente marcado recibirá su propio mensaje personalizado en su chat de WhatsApp dentro de Bandeja.
            </p>
          </div>

          <form onSubmit={handleSendBroadcast} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--ink)' }}>
                  Sección destinataria
                </label>
                <select
                  value={selectedSegment}
                  onChange={(e) => setSelectedSegment(e.target.value as ClasificacionCliente | 'todos')}
                  className="w-full rounded-lg border p-2 text-xs font-semibold focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  <option value="todos">Todos los clientes ({contactos.length})</option>
                  {opcionesLab.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label} ({contactos.filter((x) => x.clasificacion === c.key).length} clientes)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--ink)' }}>
                  Título de la campaña
                </label>
                <input
                  type="text"
                  value={bulkTitle}
                  onChange={(e) => setBulkTitle(e.target.value)}
                  placeholder="Ej.: Promoción clientes frecuentes"
                  className="w-full rounded-lg border p-2 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                  Plantilla del mensaje personalizado
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[11px] mr-1" style={{ color: 'var(--muted)' }}>
                    Insertar variable:
                  </span>
                  {VARIABLES_DISPONIBLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => handleInsertVariable(v.token)}
                      title={`Insertar ${v.label}`}
                      className="rounded border px-2 py-0.5 text-[11px] font-mono font-bold hover:opacity-80 cursor-pointer whitespace-nowrap"
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--accent)' }}
                    >
                      {v.token}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                ref={textareaRef}
                rows={4}
                value={bulkMessage}
                onChange={(e) => setBulkMessage(e.target.value)}
                placeholder="Escribe tu mensaje usando {nombre}, {primer_nombre}, {ciudad} o {seccion}..."
                className="w-full rounded-lg border p-3 text-xs sm:text-sm focus:outline-hidden leading-relaxed"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                required
              />
            </div>

            {/* Live Per-Client Personalization Preview */}
            <div
              className="rounded-lg border p-3.5 space-y-2"
              style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-xs" style={{ color: 'var(--ink)' }}>
                  Vista previa personalizada por cliente
                </span>
                {selectedRecipients.length > 0 && (
                  <select
                    value={previewContact?.id || ''}
                    onChange={(e) => setPreviewClientId(e.target.value)}
                    className="rounded-md border px-2.5 py-1 text-xs font-semibold focus:outline-hidden"
                    style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  >
                    {selectedRecipients.map((rc) => (
                      <option key={rc.id} value={rc.id}>
                        Para: {rc.nombre} ({rc.telefono})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {previewContact ? (
                <div
                  className="rounded-lg border p-3 text-xs leading-relaxed whitespace-pre-wrap"
                  style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  {renderedPreviewText}
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--warn)' }}>
                  Marca al menos un cliente de la sección a la izquierda para previsualizar y enviar el mensaje personalizado.
                </p>
              )}
            </div>

            {sendResultBanner && (
              <div
                className="p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
                style={{
                  background: 'var(--ok-bg)',
                  borderColor: 'var(--accent)',
                  color: 'var(--ok)',
                }}
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Se enviaron {sendResultBanner.sentCount} mensaje(s) personalizado(s) a Bandeja WhatsApp
                    {sendResultBanner.createdConversationsCount > 0
                      ? ` (${sendResultBanner.createdConversationsCount} chat(s) nuevo(s) creado(s))`
                      : ''}.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onNavigateToBandeja}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
                  style={{ background: 'var(--accent)' }}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Ver en Bandeja</span>
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={selectedRecipientIds.length === 0 || !bulkMessage.trim()}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-xs sm:text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              style={{ background: 'var(--accent)' }}
            >
              <Send className="h-4 w-4" />
              <span>
                Enviar mensaje personalizado a {selectedRecipientIds.length}{' '}
                {selectedRecipientIds.length === 1 ? 'cliente' : 'clientes'}
              </span>
            </button>
          </form>

          {/* Broadcast History */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
            <span className="font-bold text-xs block" style={{ color: 'var(--ink)' }}>
              Historial de mensajes enviados ({mensajesMasivos.length})
            </span>
            <div className="space-y-1.5 text-xs max-h-[220px] overflow-y-auto pr-1">
              {mensajesMasivos.map((mm) => {
                const isExpanded = expandedHistoryId === mm.id;
                return (
                  <div
                    key={mm.id}
                    className="rounded-lg border overflow-hidden"
                    style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryId(isExpanded ? null : mm.id)}
                      className="w-full p-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-bold block truncate" style={{ color: 'var(--ink)' }}>
                          {mm.titulo}
                        </span>
                        <span className="text-[11px] tabular-nums block truncate" style={{ color: 'var(--muted)' }}>
                          {getSectionLabel(mm.segmento)} · {mm.destinatariosCount} destinatario(s) · {mm.fecha}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-bold" style={{ color: 'var(--accent)' }}>
                          Enviado
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" style={{ color: 'var(--muted)' }} />
                        ) : (
                          <ChevronDown className="h-4 w-4" style={{ color: 'var(--muted)' }} />
                        )}
                      </div>
                    </button>
                    {isExpanded && (
                      <div
                        className="px-3 pb-3 pt-2 border-t text-[11px] space-y-1.5"
                        style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                      >
                        <p className="whitespace-pre-wrap" style={{ color: 'var(--ink)' }}>
                          {mm.mensaje}
                        </p>
                        {mm.destinatariosNombres && mm.destinatariosNombres.length > 0 && (
                          <p style={{ color: 'var(--muted)' }}>
                            <strong>Destinatarios:</strong> {mm.destinatariosNombres.join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Crear / Editar sección de Laboratorio */}
      {isOptionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-xl max-h-[92vh] overflow-y-auto"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between border-b pb-3 mb-4" style={{ borderColor: 'var(--line)' }}>
              <h3 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <FlaskConical className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>{editingOption ? 'Modificar sección de clientes' : 'Nueva sección de clientes'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsOptionModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOption} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--ink)' }}>
                  Nombre de la sección *
                </label>
                <input
                  type="text"
                  value={optLabel}
                  onChange={(e) => setOptLabel(e.target.value)}
                  placeholder="Ej.: Cliente VIP, Ferretería Asociada, Obra Pública..."
                  className="w-full rounded-lg border px-3 py-2 text-xs font-semibold focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--ink)' }}>
                  Descripción de la sección *
                </label>
                <textarea
                  rows={2}
                  value={optDesc}
                  onChange={(e) => setOptDesc(e.target.value)}
                  placeholder="Describe qué clientes pertenecen a esta sección y qué promociones enviarles..."
                  className="w-full rounded-lg border px-3 py-2 text-xs focus:outline-hidden"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--ink)' }}>
                  Color distintivo
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_OPTIONS.map((co) => (
                    <button
                      key={co.value}
                      type="button"
                      onClick={() => setOptColor(co.value)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        optColor === co.value ? 'ring-2 ring-emerald-500 border-emerald-500' : ''
                      }`}
                      style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${co.dotClass}`} />
                      <span>{co.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setIsOptionModalOpen(false)}
                  className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
                  style={{ background: 'var(--accent)' }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{editingOption ? 'Guardar cambios' : 'Crear sección'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal confirmar eliminación de sección */}
      {optionToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-md rounded-xl border p-5 shadow-xl"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <h4 className="text-base font-bold mb-2" style={{ color: 'var(--ink)' }}>
              ¿Eliminar sección de clientes?
            </h4>
            <p className="text-sm mb-4" style={{ color: 'var(--muted)' }}>
              Estás por eliminar <strong>{optionToDelete.label}</strong>. Los clientes asignados pasarán automáticamente a la primera sección disponible.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOptionToDelete(null)}
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--bg)', borderColor: 'var(--line)', color: 'var(--ink)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOption}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                style={{ background: 'var(--bad)' }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
