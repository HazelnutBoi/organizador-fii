import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Save,
  Upload,
  Download,
  Users,
  Search,
  RotateCcw,
} from 'lucide-react';
import {
  parseDocentesPreferenciasExcel,
  mergeDocentesPreferencias,
  downloadTemplateDocentes,
} from '../utils/excelImporter';
import {
  PERIODOS,
  cleanText,
  normalizeCode,
  makeDocenteId,
  getDocentePreferredMaterias,
} from '../utils/constants';
import { computeTeacherLoad } from '../utils/exporters';

const EMPTY_DOC = {
  id: '',
  nombre: '',
  cedula: '',
  seguroSocial: '',
  dedicacion: '',
  clasificacion: '',
  posicion: '',
  horasTope: 0,
  horasExtraord: 0,
  horasAdHonoren: 0,
  horasAdicionales: 0,
  cargoAdmin: '',
  codigoAdmin: '',
  horasAdmin: 0,
  observacion: '',
};

export const DocentesManager = ({
  docentes = [],
  planEstudios = [],
  tabsPeriodo = [],
  activePeriodo = '1er Semestre',
  onUpdateDocentes,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState(docentes[0]?.id || null);
  const [search, setSearch] = useState('');
  const [importPeriodo, setImportPeriodo] = useState(activePeriodo);
  const [importMode, setImportMode] = useState('replace_semester');
  const [prefPeriodo, setPrefPeriodo] = useState(activePeriodo);
  const [matSearch, setMatSearch] = useState('');
  const [manualCod, setManualCod] = useState('');
  const [manualNombre, setManualNombre] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_DOC);
  const [statusMsg, setStatusMsg] = useState('');
  const fileRef = useRef(null);

  const selectedDoc = useMemo(
    () => docentes.find((d) => String(d.id) === String(selectedId)) || null,
    [docentes, selectedId]
  );

  const filteredDocentes = useMemo(() => {
    const q = cleanText(search);
    return [...docentes]
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)))
      .filter((d) => {
        if (!q) return true;
        return (
          cleanText(d.nombre).includes(q) ||
          cleanText(d.cedula).includes(q) ||
          cleanText(d.clasificacion).includes(q)
        );
      });
  }, [docentes, search]);

  const selectDocente = (d) => {
    setIsCreating(false);
    setSelectedId(d.id);
    setForm({
      ...EMPTY_DOC,
      ...d,
      horasTope: Number(d.horasTope) || 0,
      horasExtraord: Number(d.horasExtraord) || 0,
      horasAdHonoren: Number(d.horasAdHonoren) || 0,
      horasAdicionales: Number(d.horasAdicionales) || 0,
      horasAdmin: Number(d.horasAdmin) || 0,
    });
  };

  const startNewDocente = () => {
    setIsCreating(true);
    setSelectedId(null);
    setForm(EMPTY_DOC);
  };

  const handleSaveDocente = (e) => {
    e.preventDefault();
    const nombre = form.nombre.trim().toUpperCase();
    if (!nombre) return;

    if (isCreating) {
      const id = makeDocenteId(nombre);
      if (docentes.some((d) => d.id === id || cleanText(d.nombre) === cleanText(nombre))) {
        alert('Ya existe un docente registrado con ese nombre.');
        return;
      }
      const nuevo = {
        ...form,
        id,
        nombre,
        horasTope: Number(form.horasTope) || 0,
        horasExtraord: Number(form.horasExtraord) || 0,
        horasAdHonoren: Number(form.horasAdHonoren) || 0,
        horasAdicionales: Number(form.horasAdicionales) || 0,
        horasAdmin: Number(form.horasAdmin) || 0,
        materias: [],
        preferenciasPorSemestre: {},
      };
      onUpdateDocentes([...docentes, nuevo].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setIsCreating(false);
      setSelectedId(id);
      setStatusMsg(`Docente ${nombre} creado.`);
    } else if (selectedDoc) {
      const updated = {
        ...selectedDoc,
        ...form,
        nombre,
        horasTope: Number(form.horasTope) || 0,
        horasExtraord: Number(form.horasExtraord) || 0,
        horasAdHonoren: Number(form.horasAdHonoren) || 0,
        horasAdicionales: Number(form.horasAdicionales) || 0,
        horasAdmin: Number(form.horasAdmin) || 0,
      };
      onUpdateDocentes(
        docentes.map((d) => (String(d.id) === String(selectedDoc.id) ? updated : d))
      );
      setStatusMsg(`Datos de ${nombre} guardados.`);
    }
  };

  const handleDeleteDocente = (d) => {
    if (!window.confirm(`¿Eliminar al docente "${d.nombre}" del catálogo?`)) return;
    const next = docentes.filter((item) => String(item.id) !== String(d.id));
    onUpdateDocentes(next);
    if (String(selectedId) === String(d.id)) {
      setSelectedId(next[0]?.id || null);
      if (next[0]) selectDocente(next[0]);
    }
  };

  const handleUploadExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseDocentesPreferenciasExcel(
        file,
        planEstudios,
        importPeriodo
      );
      if (imported.length === 0) {
        alert('No se encontraron registros válidos en el archivo Excel.');
        return;
      }
      const next = mergeDocentesPreferencias(
        docentes,
        imported,
        importPeriodo,
        importMode
      );
      onUpdateDocentes(next);
      setStatusMsg(
        `Procesados ${imported.length} docente(s) para ${importPeriodo} (${
          importMode === 'replace_semester' ? 'preferencias reemplazadas' : 'combinadas'
        }).`
      );
    } catch (err) {
      console.error(err);
      alert('Error al leer el archivo Excel de preferencias docentes.');
    } finally {
      e.target.value = '';
    }
  };

  const handleClearSemesterPrefs = () => {
    if (
      !window.confirm(
        `¿Limpiar las materias preferidas de TODOS los docentes para "${importPeriodo}"? (Se conservan sus datos personales y otros semestres.)`
      )
    )
      return;
    const next = docentes.map((d) => {
      const prefs = { ...(d.preferenciasPorSemestre || {}) };
      delete prefs[importPeriodo];
      return { ...d, preferenciasPorSemestre: prefs };
    });
    onUpdateDocentes(next);
    setStatusMsg(`Preferencias de ${importPeriodo} reiniciadas.`);
  };

  // Preferencias del docente seleccionado para prefPeriodo
  const currentPrefs = useMemo(() => {
    if (!selectedDoc) return [];
    const semList = selectedDoc.preferenciasPorSemestre?.[prefPeriodo];
    return Array.isArray(semList) ? semList : [];
  }, [selectedDoc, prefPeriodo]);

  const catalogSuggestions = useMemo(() => {
    const q = cleanText(matSearch);
    const seen = new Set();
    return planEstudios
      .filter((m) => {
        const c = normalizeCode(m.codigo);
        if (!c || seen.has(c)) return false;
        if (!q) {
          seen.add(c);
          return true;
        }
        const match = cleanText(m.codigo).includes(q) || cleanText(m.nombre).includes(q);
        if (match) seen.add(c);
        return match;
      })
      .slice(0, 12);
  }, [planEstudios, matSearch]);

  const addPreferredMateria = (matItem) => {
    if (!selectedDoc) return;
    const code = normalizeCode(matItem.codigo);
    const nombre = String(matItem.nombre || '').trim().toUpperCase();
    if (!code && !nombre) return;

    const exists = currentPrefs.some(
      (p) =>
        (code && normalizeCode(p.codigo) === code) ||
        (!code && cleanText(p.nombre) === cleanText(nombre))
    );
    if (exists) return;

    const updatedPrefs = {
      ...(selectedDoc.preferenciasPorSemestre || {}),
      [prefPeriodo]: [
        ...currentPrefs,
        {
          codigo: code,
          nombre: nombre || 'SIN NOMBRE',
          horasT: Number(matItem.horasT) || 0,
          horasL: Number(matItem.horasL) || 0,
        },
      ],
    };

    onUpdateDocentes(
      docentes.map((d) =>
        String(d.id) === String(selectedDoc.id)
          ? { ...d, preferenciasPorSemestre: updatedPrefs }
          : d
      )
    );
  };

  const removePreferredMateria = (idx) => {
    if (!selectedDoc) return;
    const updatedList = currentPrefs.filter((_, i) => i !== idx);
    const updatedPrefs = {
      ...(selectedDoc.preferenciasPorSemestre || {}),
      [prefPeriodo]: updatedList,
    };
    onUpdateDocentes(
      docentes.map((d) =>
        String(d.id) === String(selectedDoc.id)
          ? { ...d, preferenciasPorSemestre: updatedPrefs }
          : d
      )
    );
  };

  const copyGlobalToSemester = () => {
    if (!selectedDoc) return;
    const global = Array.isArray(selectedDoc.materias) ? selectedDoc.materias : [];
    const updatedPrefs = {
      ...(selectedDoc.preferenciasPorSemestre || {}),
      [prefPeriodo]: global,
    };
    onUpdateDocentes(
      docentes.map((d) =>
        String(d.id) === String(selectedDoc.id)
          ? { ...d, preferenciasPorSemestre: updatedPrefs }
          : d
      )
    );
  };

  // Inicializar form la primera vez si selectedDoc existe y form está vacío
  React.useEffect(() => {
    if (selectedDoc && !isCreating && form.id !== selectedDoc.id) {
      selectDocente(selectedDoc);
    }
  }, [selectedDoc?.id]);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Users size={22} />
            <div>
              <h2 className="text-lg font-bold">Docentes y Preferencias por Semestre</h2>
              <p className="text-xs text-indigo-200">
                {docentes.length} docente(s) · Agrupa por nombre normalizado al importar Excel
              </p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-1 rounded-full">
            <X size={20} />
          </button>
        </div>

        {/* Barra Excel */}
        <div className="p-3 bg-indigo-50 border-b border-indigo-200 flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={importPeriodo}
              onChange={(e) => setImportPeriodo(e.target.value)}
              className="px-2.5 py-1.5 border border-indigo-300 rounded-lg text-xs bg-white font-bold text-indigo-900"
            >
              {PERIODOS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={importMode}
              onChange={(e) => setImportMode(e.target.value)}
              className="px-2.5 py-1.5 border border-indigo-300 rounded-lg text-xs bg-white font-semibold"
            >
              <option value="replace_semester">Reemplazar preferencias del semestre</option>
              <option value="merge">Combinar con existentes</option>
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
              className="px-3 py-1.5 bg-indigo-700 text-white rounded-lg text-xs font-bold hover:bg-indigo-800 flex items-center gap-1.5"
            >
              <Upload size={14} /> Subir Excel de Preferencias
            </button>
            <button
              onClick={() => downloadTemplateDocentes(importPeriodo)}
              className="px-3 py-1.5 bg-white border border-indigo-400 text-indigo-800 rounded-lg text-xs font-bold hover:bg-indigo-100 flex items-center gap-1.5"
            >
              <Download size={14} /> Plantilla Excel
            </button>
            <button
              onClick={handleClearSemesterPrefs}
              className="px-3 py-1.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-bold hover:bg-red-100 flex items-center gap-1.5"
              title={`Borrar solo preferencias de ${importPeriodo}`}
            >
              <RotateCcw size={13} /> Limpiar {importPeriodo}
            </button>
          </div>
          {statusMsg && (
            <span className="text-xs font-semibold text-indigo-900 bg-indigo-100 px-2 py-1 rounded">
              {statusMsg}
            </span>
          )}
        </div>

        {/* Cuerpo dividido */}
        <div className="flex flex-1 min-h-0">
          {/* Lista izquierda */}
          <div className="w-80 border-r border-slate-200 flex flex-col bg-slate-50">
            <div className="p-2.5 border-b border-slate-200 space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar docente..."
                  className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white outline-none"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button
                onClick={startNewDocente}
                className="w-full py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 flex items-center justify-center gap-1"
              >
                <Plus size={14} /> Nuevo Docente
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
              {filteredDocentes.map((d) => {
                const load = computeTeacherLoad(d, tabsPeriodo);
                const prefsSem = getDocentePreferredMaterias(d, activePeriodo);
                const active = !isCreating && String(d.id) === String(selectedId);
                return (
                  <button
                    key={d.id}
                    onClick={() => selectDocente(d)}
                    className={`w-full text-left p-2.5 transition-colors ${
                      active ? 'bg-indigo-100 border-l-4 border-indigo-700' : 'hover:bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-800 truncate">{d.nombre}</p>
                    <div className="flex justify-between items-center mt-1 text-[10px]">
                      <span className="text-slate-500">
                        {prefsSem.length} pref. ({activePeriodo})
                      </span>
                      <span
                        className={`font-bold px-1.5 py-0.5 rounded ${
                          load.horasRequeridas > 0 && load.diferencia < 0
                            ? 'bg-red-100 text-red-700'
                            : load.horasRequeridas > 0 && load.diferencia > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {load.totalGeneral} / {load.horasRequeridas || '—'} h
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Panel derecho de detalle */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {!selectedDoc && !isCreating ? (
              <div className="text-center py-20 text-slate-400 text-sm">
                Selecciona un docente de la lista o crea uno nuevo.
              </div>
            ) : (
              <>
                <form onSubmit={handleSaveDocente} className="space-y-4">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                    <h3 className="font-bold text-slate-800 text-base">
                      {isCreating ? 'Crear Nuevo Docente' : `Perfil: ${selectedDoc?.nombre}`}
                    </h3>
                    <div className="flex gap-2">
                      {!isCreating && selectedDoc && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDocente(selectedDoc)}
                          className="px-3 py-1.5 bg-red-50 text-red-700 rounded-lg text-xs font-bold hover:bg-red-100 flex items-center gap-1"
                        >
                          <Trash2 size={13} /> Eliminar
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 flex items-center gap-1"
                      >
                        <Save size={13} /> Guardar perfil
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-600 block mb-1">Nombre completo *</label>
                      <input
                        required
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded uppercase"
                        value={form.nombre}
                        onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">Cédula</label>
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.cedula}
                        onChange={(e) => setForm({ ...form, cedula: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">S. Social</label>
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.seguroSocial}
                        onChange={(e) => setForm({ ...form, seguroSocial: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">Dedicación</label>
                      <input
                        placeholder="Tiempo Parcial / Completo"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.dedicacion}
                        onChange={(e) => setForm({ ...form, dedicacion: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">No. Posición</label>
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.posicion}
                        onChange={(e) => setForm({ ...form, posicion: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-600 block mb-1">Categoría / Clasificación</label>
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded uppercase"
                        value={form.clasificacion}
                        onChange={(e) => setForm({ ...form, clasificacion: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-amber-800 block mb-1">Horas Requeridas (Meta)</label>
                      <input
                        type="number"
                        min="0"
                        className="w-full px-2.5 py-1.5 border border-amber-400 bg-amber-50 rounded font-bold text-amber-950"
                        value={form.horasTope}
                        onChange={(e) => setForm({ ...form, horasTope: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">Extraord.</label>
                      <input
                        type="number"
                        min="0"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.horasExtraord}
                        onChange={(e) => setForm({ ...form, horasExtraord: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">AdHonoren</label>
                      <input
                        type="number"
                        min="0"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.horasAdHonoren}
                        onChange={(e) => setForm({ ...form, horasAdHonoren: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 block mb-1">Adicionales</label>
                      <input
                        type="number"
                        min="0"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.horasAdicionales}
                        onChange={(e) => setForm({ ...form, horasAdicionales: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-600 block mb-1">
                        Cargo de investigación, extensión o administración
                      </label>
                      <input
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.cargoAdmin}
                        onChange={(e) => setForm({ ...form, cargoAdmin: e.target.value })}
                      />
                    </div>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="font-bold text-slate-600 block mb-1">Código</label>
                        <input
                          className="w-full px-2 py-1.5 border border-slate-300 rounded"
                          value={form.codigoAdmin}
                          onChange={(e) => setForm({ ...form, codigoAdmin: e.target.value })}
                        />
                      </div>
                      <div className="w-16">
                        <label className="font-bold text-slate-600 block mb-1">Hrs</label>
                        <input
                          type="number"
                          min="0"
                          className="w-full px-2 py-1.5 border border-slate-300 rounded"
                          value={form.horasAdmin}
                          onChange={(e) => setForm({ ...form, horasAdmin: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="md:col-span-3">
                      <label className="font-bold text-slate-600 block mb-1">Observación (PDF)</label>
                      <textarea
                        rows={2}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                        value={form.observacion}
                        onChange={(e) => setForm({ ...form, observacion: e.target.value })}
                      />
                    </div>
                  </div>
                </form>

                {/* Materias preferidas por semestre */}
                {!isCreating && selectedDoc && (
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <h4 className="font-bold text-slate-800 text-sm">
                        Materias preferidas por semestre
                      </h4>
                      <div className="flex gap-2 items-center">
                        <select
                          value={prefPeriodo}
                          onChange={(e) => setPrefPeriodo(e.target.value)}
                          className="px-2.5 py-1 border border-indigo-300 rounded text-xs font-bold text-indigo-900 bg-indigo-50"
                        >
                          {PERIODOS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        {currentPrefs.length === 0 && (selectedDoc.materias || []).length > 0 && (
                          <button
                            onClick={copyGlobalToSemester}
                            className="px-2.5 py-1 bg-slate-100 border border-slate-300 rounded text-[11px] font-semibold hover:bg-slate-200"
                          >
                            Copiar lista histórica ({selectedDoc.materias.length})
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Etiquetas de materias preferidas actuales */}
                    <div className="flex flex-wrap gap-1.5 min-h-[38px] p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                      {currentPrefs.length === 0 ? (
                        <span className="text-xs text-slate-400">
                          Sin preferencias específicas para {prefPeriodo}. (Al asignar en horario se usará la lista histórica si existe.)
                        </span>
                      ) : (
                        currentPrefs.map((m, idx) => (
                          <span
                            key={`${m.codigo}-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-100 text-indigo-900 text-[11px] font-semibold"
                          >
                            <span className="font-mono font-bold">{m.codigo || 'S/C'}</span>
                            <span>{m.nombre}</span>
                            <button
                              onClick={() => removePreferredMateria(idx)}
                              className="hover:text-red-600"
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))
                      )}
                    </div>

                    {/* Buscar en catálogo */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-600">
                          Agregar desde catálogo de materias
                        </label>
                        <input
                          type="text"
                          placeholder="Buscar código o nombre..."
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                          value={matSearch}
                          onChange={(e) => setMatSearch(e.target.value)}
                        />
                        <div className="max-h-36 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100">
                          {catalogSuggestions.map((m) => (
                            <button
                              key={`${m.codigo}-${m.nombre}`}
                              type="button"
                              onClick={() => addPreferredMateria(m)}
                              className="w-full text-left px-2.5 py-1.5 text-[11px] hover:bg-indigo-50 flex justify-between items-center"
                            >
                              <span>
                                <strong className="font-mono">{m.codigo}</strong> — {m.nombre}
                              </span>
                              <Plus size={12} className="text-indigo-600 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Agregar manual */}
                      <div className="space-y-2">
                        <label className="text-[11px] font-bold text-slate-600">
                          O agregar materia manualmente
                        </label>
                        <input
                          placeholder="Código (ej: 1180)"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs font-mono uppercase"
                          value={manualCod}
                          onChange={(e) => setManualCod(e.target.value)}
                        />
                        <input
                          placeholder="Nombre de la asignatura"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs uppercase"
                          value={manualNombre}
                          onChange={(e) => setManualNombre(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            addPreferredMateria({ codigo: manualCod, nombre: manualNombre });
                            setManualCod('');
                            setManualNombre('');
                          }}
                          className="px-3 py-1.5 bg-indigo-600 text-white rounded text-xs font-bold hover:bg-indigo-700"
                        >
                          Agregar preferencia
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DocentesManager;
