import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit,
  Save,
  Upload,
  Download,
  Building,
  Wifi,
  Search,
} from 'lucide-react';
import {
  parseSalonesExcel,
  mergeSalones,
  downloadTemplateSalones,
} from '../utils/excelImporter';
import { makeSalonId, cleanText, isVirtualSalonName } from '../utils/constants';

const EMPTY_FORM = {
  id: '',
  nombre: '',
  edificio: '',
  capacidad: 0,
  esVirtual: false,
  notas: '',
};

export const SalonesManager = ({ salones = [], onUpdateSalones, onClose }) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [importMode, setImportMode] = useState('merge');
  const [statusMsg, setStatusMsg] = useState('');
  const fileRef = useRef(null);

  const filtered = useMemo(() => {
    const q = cleanText(search);
    return [...salones]
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)))
      .filter((s) => {
        if (filtroTipo === 'virtual' && !s.esVirtual) return false;
        if (filtroTipo === 'presencial' && s.esVirtual) return false;
        if (!q) return true;
        return (
          cleanText(s.nombre).includes(q) ||
          cleanText(s.edificio).includes(q) ||
          cleanText(s.notas).includes(q)
        );
      });
  }, [salones, search, filtroTipo]);

  const countVirtuales = salones.filter((s) => s.esVirtual).length;
  const countPresenciales = salones.length - countVirtuales;

  const handleSave = (e) => {
    e.preventDefault();
    const nombre = form.nombre.trim().toUpperCase();
    if (!nombre) return;
    const esVirtual = Boolean(form.esVirtual || isVirtualSalonName(nombre));
    const entry = {
      id: editingId || makeSalonId(nombre),
      nombre,
      edificio: form.edificio.trim() || (esVirtual ? 'Plataforma Virtual' : ''),
      capacidad: Number(form.capacidad) || 0,
      esVirtual,
      notas: form.notas.trim(),
    };

    if (editingId) {
      onUpdateSalones(salones.map((s) => (s.id === editingId ? entry : s)));
      setStatusMsg(`Salón ${entry.nombre} actualizado.`);
    } else {
      if (salones.some((s) => cleanText(s.nombre) === cleanText(nombre))) {
        alert('Ya existe un salón con ese nombre.');
        return;
      }
      onUpdateSalones([...salones, entry].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setStatusMsg(`Salón ${entry.nombre} agregado.`);
    }
    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const handleEdit = (salon) => {
    setEditingId(salon.id);
    setForm({
      id: salon.id,
      nombre: salon.nombre || '',
      edificio: salon.edificio || '',
      capacidad: salon.capacidad || 0,
      esVirtual: Boolean(salon.esVirtual),
      notas: salon.notas || '',
    });
  };

  const handleDelete = (salon) => {
    if (!window.confirm(`¿Eliminar el salón "${salon.nombre}"?`)) return;
    onUpdateSalones(salones.filter((s) => s.id !== salon.id));
  };

  const handleUploadExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseSalonesExcel(file);
      if (imported.length === 0) {
        alert('No se encontraron salones válidos en el archivo Excel.');
        return;
      }
      const next = mergeSalones(salones, imported, importMode);
      onUpdateSalones(next);
      setStatusMsg(
        `Importación completada: ${imported.length} salón(es) procesados (${
          importMode === 'replace' ? 'reemplazado todo' : 'combinado'
        }).`
      );
    } catch (err) {
      console.error(err);
      alert('Error al leer el archivo Excel de salones.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-teal-800 text-white p-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Building size={22} />
            <div>
              <h2 className="text-lg font-bold">Salones Presenciales y Virtuales</h2>
              <p className="text-xs text-teal-100">
                {countPresenciales} presencial(es) · {countVirtuales} virtual(es) (sin choque físico)
              </p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-1 rounded-full">
            <X size={20} />
          </button>
        </div>

        {/* Barra Excel */}
        <div className="p-3 bg-teal-50 border-b border-teal-200 flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={importMode}
              onChange={(e) => setImportMode(e.target.value)}
              className="px-2.5 py-1.5 border border-teal-300 rounded-lg text-xs bg-white font-semibold"
            >
              <option value="merge">Combinar / Actualizar</option>
              <option value="replace">Reemplazar catálogo completo</option>
            </select>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleUploadExcel}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1.5 bg-teal-700 text-white rounded-lg text-xs font-bold hover:bg-teal-800 flex items-center gap-1.5"
            >
              <Upload size={14} /> Subir Excel de Salones
            </button>
            <button
              onClick={downloadTemplateSalones}
              className="px-3 py-1.5 bg-white border border-teal-400 text-teal-800 rounded-lg text-xs font-bold hover:bg-teal-100 flex items-center gap-1.5"
            >
              <Download size={14} /> Plantilla Excel
            </button>
          </div>
          {statusMsg && (
            <span className="text-xs font-semibold text-teal-900 bg-teal-100 px-2 py-1 rounded">
              {statusMsg}
            </span>
          )}
        </div>

        {/* Formulario */}
        <form
          onSubmit={handleSave}
          className="p-4 border-b border-slate-200 bg-slate-50 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
        >
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Nombre / Código *
            </label>
            <input
              required
              placeholder="Ej: 9B-1 o VIRTUAL"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
              value={form.nombre}
              onChange={(e) => {
                const val = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  nombre: val,
                  esVirtual: prev.esVirtual || isVirtualSalonName(val),
                }));
              }}
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Edificio / Plataforma
            </label>
            <input
              placeholder="Edificio 9 / Teams"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              value={form.edificio}
              onChange={(e) => setForm({ ...form, edificio: e.target.value })}
            />
          </div>
          <div className="md:col-span-1">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Cap.
            </label>
            <input
              type="number"
              min="0"
              className="w-full px-2 py-1.5 border border-slate-300 rounded text-sm"
              value={form.capacidad}
              onChange={(e) => setForm({ ...form, capacidad: e.target.value })}
            />
          </div>
          <div className="md:col-span-2 flex items-center gap-2 pb-1.5">
            <input
              id="salon-virtual-check"
              type="checkbox"
              checked={form.esVirtual}
              onChange={(e) => setForm({ ...form, esVirtual: e.target.checked })}
              className="rounded border-slate-300"
            />
            <label
              htmlFor="salon-virtual-check"
              className="text-xs font-bold text-teal-800 flex items-center gap-1 cursor-pointer"
            >
              <Wifi size={13} /> Virtual
            </label>
          </div>
          <div className="md:col-span-3 flex gap-1.5">
            <button
              type="submit"
              className="flex-1 px-3 py-1.5 bg-blue-600 text-white rounded text-sm font-bold hover:bg-blue-700 flex items-center justify-center gap-1"
            >
              {editingId ? <Save size={14} /> : <Plus size={14} />}
              {editingId ? 'Actualizar' : 'Agregar'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="px-2.5 py-1.5 bg-slate-200 text-slate-700 rounded text-sm font-semibold hover:bg-slate-300"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>

        {/* Filtros y lista */}
        <div className="p-3 border-b border-slate-200 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar salón o edificio..."
              className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm outline-none"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
            {['todos', 'presencial', 'virtual'].map((tipo) => (
              <button
                key={tipo}
                onClick={() => setFiltroTipo(tipo)}
                className={`px-3 py-1 rounded-md capitalize ${
                  filtroTipo === tipo
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {tipo}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto flex-1 p-3">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-sm">
              No hay salones para mostrar. Sube tu archivo Excel o agrega uno manualmente.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filtered.map((s) => (
                <div
                  key={s.id}
                  className={`border rounded-lg p-3 flex justify-between items-start gap-2 ${
                    s.esVirtual
                      ? 'bg-teal-50/60 border-teal-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {s.nombre}
                      </span>
                      {s.esVirtual ? (
                        <span className="text-[10px] font-bold bg-teal-600 text-white px-1.5 py-0.5 rounded flex items-center gap-0.5">
                          <Wifi size={10} /> Virtual
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                          Presencial
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {s.edificio || '—'}
                      {s.capacidad > 0 ? ` · Cap. ${s.capacidad}` : ''}
                    </p>
                    {s.notas && (
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {s.notas}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      onClick={() => handleEdit(s)}
                      className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                    >
                      <Edit size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(s)}
                      className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SalonesManager;