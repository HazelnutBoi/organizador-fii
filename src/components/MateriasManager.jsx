import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit,
  Save,
  Upload,
  Download,
  BookOpen,
  Search,
} from 'lucide-react';
import {
  parseMateriasExcel,
  mergeMaterias,
  downloadTemplateMaterias,
} from '../utils/excelImporter';
import {
  cleanText,
  normalizeCode,
  getMateriaKey,
} from '../utils/constants';

const EMPTY_MAT = {
  codigo: '',
  nombre: '',
  carrera: '',
  anio: '1',
  semestre: '1',
  horasT: 3,
  horasL: 0,
  codHora: '',
  esFII: true,
};

export const MateriasManager = ({
  planEstudios = [],
  carreras = [],
  onUpdatePlan,
  onClose,
}) => {
  const [form, setForm] = useState(EMPTY_MAT);
  const [editingKey, setEditingKey] = useState(null);
  const [search, setSearch] = useState('');
  const [filtroCarrera, setFiltroCarrera] = useState('todas');
  const [filtroSemestre, setFiltroSemestre] = useState('todos');
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [importMode, setImportMode] = useState('merge');
  const [defaultCarreraImport, setDefaultCarreraImport] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileRef = useRef(null);

  const carrerasUnicas = useMemo(() => {
    const map = new Map();
    carreras.forEach((c) => map.set(cleanText(c), c));
    planEstudios.forEach((m) => {
      if (m?.carrera) map.set(cleanText(m.carrera), m.carrera);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [carreras, planEstudios]);

  const filtered = useMemo(() => {
    const q = cleanText(search);
    return planEstudios.filter((m) => {
      if (filtroCarrera !== 'todas' && cleanText(m.carrera) !== cleanText(filtroCarrera))
        return false;
      if (filtroSemestre !== 'todos' && String(m.semestre || '') !== filtroSemestre)
        return false;
      if (filtroTipo === 'fii' && m.esFII === false) return false;
      if (filtroTipo === 'externa' && m.esFII !== false) return false;
      if (!q) return true;
      return (
        cleanText(m.codigo).includes(q) ||
        cleanText(m.nombre).includes(q) ||
        cleanText(m.carrera).includes(q)
      );
    });
  }, [planEstudios, search, filtroCarrera, filtroSemestre, filtroTipo]);

  const handleSave = (e) => {
    e.preventDefault();
    const codigo = normalizeCode(form.codigo);
    const nombre = form.nombre.trim().toUpperCase();
    if (!codigo || !nombre) return;

    const entry = {
      codigo,
      nombre,
      carrera: form.carrera.trim() || 'General',
      anio: String(form.anio || '1'),
      semestre: String(form.semestre || ''),
      horasT: Number(form.horasT) || 0,
      horasL: Number(form.horasL) || 0,
      codHora: form.codHora.trim().toUpperCase(),
      esFII: Boolean(form.esFII),
    };

    if (editingKey) {
      onUpdatePlan(
        planEstudios.map((m) => (getMateriaKey(m) === editingKey ? entry : m))
      );
      setStatusMsg(`Materia ${entry.codigo} actualizada.`);
    } else {
      const nextKey = getMateriaKey(entry);
      if (planEstudios.some((m) => getMateriaKey(m) === nextKey)) {
        alert('Ya existe esa materia en la misma carrera, año y semestre.');
        return;
      }
      onUpdatePlan([...planEstudios, entry]);
      setStatusMsg(`Materia ${entry.codigo} agregada.`);
    }
    setForm({ ...EMPTY_MAT, carrera: form.carrera });
    setEditingKey(null);
  };

  const handleEdit = (mat) => {
    setEditingKey(getMateriaKey(mat));
    setForm({
      codigo: mat.codigo || '',
      nombre: mat.nombre || '',
      carrera: mat.carrera || '',
      anio: String(mat.anio || '1'),
      semestre: String(mat.semestre ?? ''),
      horasT: Number(mat.horasT) || 0,
      horasL: Number(mat.horasL) || 0,
      codHora: mat.codHora || '',
      esFII: mat.esFII !== false,
    });
  };

  const handleDelete = (mat) => {
    const k = getMateriaKey(mat);
    if (!window.confirm(`¿Eliminar ${mat.codigo} - ${mat.nombre}?`)) return;
    onUpdatePlan(planEstudios.filter((m) => getMateriaKey(m) !== k));
  };

  const handleUploadExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseMateriasExcel(file, {
        carrera: defaultCarreraImport || undefined,
      });
      if (imported.length === 0) {
        alert('No se encontraron materias válidas en el archivo.');
        return;
      }
      const next = mergeMaterias(planEstudios, imported, importMode);
      onUpdatePlan(next);
      setStatusMsg(
        `Importadas ${imported.length} materia(s) (${
          importMode === 'replace' ? 'reemplazo total' : 'combinado'
        }).`
      );
    } catch (err) {
      console.error(err);
      alert('Error al leer el archivo Excel de materias.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDeleteFiltered = () => {
    if (filtered.length === 0) return;
    const msg =
      filtroCarrera !== 'todas' || filtroSemestre !== 'todos'
        ? `¿Eliminar las ${filtered.length} materias filtradas actualmente?`
        : `¿Eliminar TODAS las ${filtered.length} materias del catálogo?`;
    if (!window.confirm(msg)) return;
    const keysToDelete = new Set(filtered.map(getMateriaKey));
    onUpdatePlan(planEstudios.filter((m) => !keysToDelete.has(getMateriaKey(m))));
    setStatusMsg(`Eliminadas ${keysToDelete.size} materia(s).`);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-blue-900 text-white p-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <BookOpen size={22} />
            <div>
              <h2 className="text-lg font-bold">Catálogo de Materias y Plan de Estudios</h2>
              <p className="text-xs text-blue-200">
                {planEstudios.length} materia(s) registradas · Soporta carga Excel por semestre
              </p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-1 rounded-full">
            <X size={20} />
          </button>
        </div>

        {/* Barra de importación Excel */}
        <div className="p-3 bg-blue-50 border-b border-blue-200 flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={importMode}
              onChange={(e) => setImportMode(e.target.value)}
              className="px-2.5 py-1.5 border border-blue-300 rounded-lg text-xs bg-white font-semibold"
            >
              <option value="merge">Combinar / Actualizar</option>
              <option value="replace">Reemplazar catálogo completo</option>
            </select>
            <input
              type="text"
              placeholder="Carrera por defecto (si falta columna)"
              className="px-2.5 py-1.5 border border-blue-300 rounded-lg text-xs bg-white w-56"
              value={defaultCarreraImport}
              onChange={(e) => setDefaultCarreraImport(e.target.value)}
            />
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleUploadExcel}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1.5 bg-blue-700 text-white rounded-lg text-xs font-bold hover:bg-blue-800 flex items-center gap-1.5"
            >
              <Upload size={14} /> Subir Excel de Materias
            </button>
            <button
              onClick={downloadTemplateMaterias}
              className="px-3 py-1.5 bg-white border border-blue-400 text-blue-800 rounded-lg text-xs font-bold hover:bg-blue-100 flex items-center gap-1.5"
            >
              <Download size={14} /> Plantilla Excel
            </button>
          </div>
          {statusMsg && (
            <span className="text-xs font-semibold text-blue-900 bg-blue-100 px-2 py-1 rounded">
              {statusMsg}
            </span>
          )}
        </div>

        {/* Formulario agregar/editar */}
        <form
          onSubmit={handleSave}
          className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 md:grid-cols-12 gap-2 items-end"
        >
          <div className="col-span-1 md:col-span-1">
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Código *</label>
            <input
              required
              placeholder="7987"
              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs font-mono uppercase"
              value={form.codigo}
              onChange={(e) => setForm({ ...form, codigo: e.target.value })}
            />
          </div>
          <div className="col-span-1 md:col-span-3">
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Asignatura *</label>
            <input
              required
              placeholder="CÁLCULO I"
              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs uppercase"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            />
          </div>
          <div className="col-span-2 md:col-span-2">
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Carrera</label>
            <input
              list="carreras-datalist-mat"
              placeholder="Lic. en..."
              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs"
              value={form.carrera}
              onChange={(e) => setForm({ ...form, carrera: e.target.value })}
            />
            <datalist id="carreras-datalist-mat">
              {carrerasUnicas.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="col-span-1 md:col-span-1">
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Año</label>
            <input
              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs"
              value={form.anio}
              onChange={(e) => setForm({ ...form, anio: e.target.value })}
            />
          </div>
          <div className="col-span-1 md:col-span-1">
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Sem.</label>
            <select
              className="w-full px-1 py-1.5 border border-slate-300 rounded text-xs"
              value={form.semestre}
              onChange={(e) => setForm({ ...form, semestre: e.target.value })}
            >
              <option value="0">0 (Anual)</option>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="VERANO">Verano</option>
              <option value="">Electiva</option>
            </select>
          </div>
          <div className="col-span-1 md:col-span-1 flex gap-1">
            <div className="flex-1">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">T</label>
              <input
                type="number"
                min="0"
                className="w-full px-1.5 py-1.5 border border-slate-300 rounded text-xs"
                value={form.horasT}
                onChange={(e) => setForm({ ...form, horasT: e.target.value })}
              />
            </div>
            <div className="flex-1">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">L</label>
              <input
                type="number"
                min="0"
                className="w-full px-1.5 py-1.5 border border-slate-300 rounded text-xs"
                value={form.horasL}
                onChange={(e) => setForm({ ...form, horasL: e.target.value })}
              />
            </div>
          </div>
          <div className="col-span-1 md:col-span-1">
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">C. Hora</label>
            <input
              placeholder="0629"
              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs font-mono"
              value={form.codHora}
              onChange={(e) => setForm({ ...form, codHora: e.target.value })}
            />
          </div>
          <div className="col-span-1 md:col-span-1 flex items-center gap-1 pb-1.5">
            <input
              id="mat-esfii"
              type="checkbox"
              checked={form.esFII}
              onChange={(e) => setForm({ ...form, esFII: e.target.checked })}
            />
            <label htmlFor="mat-esfii" className="text-[11px] font-bold text-amber-800 cursor-pointer">
              Es FII
            </label>
          </div>
          <div className="col-span-1 md:col-span-1 flex gap-1">
            <button
              type="submit"
              className="flex-1 py-1.5 px-2 bg-blue-600 text-white rounded text-xs font-bold hover:bg-blue-700 flex items-center justify-center gap-1"
            >
              {editingKey ? <Save size={13} /> : <Plus size={13} />}
              {editingKey ? 'OK' : 'Add'}
            </button>
            {editingKey && (
              <button
                type="button"
                onClick={() => {
                  setEditingKey(null);
                  setForm(EMPTY_MAT);
                }}
                className="p-1.5 bg-slate-200 rounded text-slate-700"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </form>

        {/* Filtros */}
        <div className="p-3 border-b border-slate-200 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por código, nombre o carrera..."
              className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
            value={filtroCarrera}
            onChange={(e) => setFiltroCarrera(e.target.value)}
          >
            <option value="todas">Todas las carreras</option>
            {carrerasUnicas.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
            value={filtroSemestre}
            onChange={(e) => setFiltroSemestre(e.target.value)}
          >
            <option value="todos">Todos los semestres</option>
            <option value="0">0 (Anual)</option>
            <option value="1">1er Sem.</option>
            <option value="2">2do Sem.</option>
            <option value="VERANO">Verano</option>
            <option value="">Sin sem. / Electiva</option>
          </select>
          <select
            className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
          >
            <option value="todos">FII + Externas</option>
            <option value="fii">Solo FII</option>
            <option value="externa">Solo Externas</option>
          </select>
          <span className="text-xs text-slate-500 font-semibold">
            {filtered.length} resultado(s)
          </span>
          {filtered.length > 0 && (
            <button
              onClick={handleDeleteFiltered}
              className="px-2.5 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg text-xs font-bold hover:bg-red-100 flex items-center gap-1"
            >
              <Trash2 size={12} /> Borrar filtradas
            </button>
          )}
        </div>

        {/* Tabla */}
        <div className="overflow-y-auto flex-1">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100 sticky top-0 text-slate-700 border-b border-slate-300">
              <tr>
                <th className="p-2">Código</th>
                <th className="p-2">Asignatura</th>
                <th className="p-2">Carrera</th>
                <th className="p-2 text-center">Año/Sem</th>
                <th className="p-2 text-center">T</th>
                <th className="p-2 text-center">L</th>
                <th className="p-2 text-center">C. Hora</th>
                <th className="p-2 text-center">Tipo</th>
                <th className="p-2 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <tr key={getMateriaKey(m)} className="hover:bg-slate-50">
                  <td className="p-2 font-mono font-bold text-slate-800">{m.codigo}</td>
                  <td className="p-2 font-medium text-slate-800">{m.nombre}</td>
                  <td className="p-2 text-slate-500">{m.carrera}</td>
                  <td className="p-2 text-center">
                    {m.anio}° / {m.semestre || 'EE'}
                  </td>
                  <td className="p-2 text-center font-bold text-blue-700">{m.horasT}</td>
                  <td className="p-2 text-center font-bold text-yellow-700">{m.horasL}</td>
                  <td className="p-2 text-center font-mono text-slate-600">{m.codHora || '—'}</td>
                  <td className="p-2 text-center">
                    {m.esFII === false ? (
                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[10px]">
                        Externa
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                        FII
                      </span>
                    )}
                  </td>
                  <td className="p-2 text-center">
                    <div className="flex justify-center gap-1">
                      <button
                        onClick={() => handleEdit(m)}
                        className="p-1 text-slate-500 hover:text-blue-600 rounded"
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        onClick={() => handleDelete(m)}
                        className="p-1 text-slate-500 hover:text-red-600 rounded"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    Sin materias para mostrar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default MateriasManager;