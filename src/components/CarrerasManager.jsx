import React, { useState } from 'react';
import { X, Plus, Trash2, Edit, Check, GraduationCap, RefreshCw } from 'lucide-react';
import { cleanText } from '../utils/constants';

export const CarrerasManager = ({
  carreras = [],
  planEstudios = [],
  onUpdateCarreras,
  onClose,
}) => {
  const [nuevaCarrera, setNuevaCarrera] = useState('');
  const [editingIdx, setEditingIdx] = useState(null);
  const [editingVal, setEditingVal] = useState('');

  const handleAdd = (e) => {
    e.preventDefault();
    const trimmed = nuevaCarrera.trim();
    if (!trimmed) return;
    if (carreras.some((c) => cleanText(c) === cleanText(trimmed))) {
      alert('Esa carrera ya existe en la lista.');
      return;
    }
    onUpdateCarreras([...carreras, trimmed].sort((a, b) => a.localeCompare(b)));
    setNuevaCarrera('');
  };

  const handleDelete = (carrera) => {
    if (!window.confirm(`¿Eliminar "${carrera}" del catálogo de carreras?`)) return;
    onUpdateCarreras(carreras.filter((c) => c !== carrera));
  };

  const handleSaveEdit = (idx) => {
    const trimmed = editingVal.trim();
    if (!trimmed) return;
    const next = [...carreras];
    next[idx] = trimmed;
    onUpdateCarreras(next.sort((a, b) => a.localeCompare(b)));
    setEditingIdx(null);
    setEditingVal('');
  };

  const handleDetectFromPlan = () => {
    const set = new Map();
    carreras.forEach((c) => set.set(cleanText(c), c));
    planEstudios.forEach((m) => {
      const c = String(m?.carrera || '').trim();
      if (c && !set.has(cleanText(c))) set.set(cleanText(c), c);
    });
    onUpdateCarreras(Array.from(set.values()).sort((a, b) => a.localeCompare(b)));
  };

  const countMaterias = (carrera) =>
    planEstudios.filter((m) => cleanText(m?.carrera) === cleanText(carrera)).length;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="bg-slate-800 text-white p-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <GraduationCap size={22} />
            <h2 className="text-lg font-bold">Gestión de Carreras</h2>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-1 rounded-full">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              type="text"
              placeholder="Ej: Licenciatura en Ingeniería Industrial"
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
              value={nuevaCarrera}
              onChange={(e) => setNuevaCarrera(e.target.value)}
            />
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 flex items-center gap-1"
            >
              <Plus size={16} /> Agregar
            </button>
          </form>
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-500">
              {carreras.length} carrera(s) registrada(s)
            </span>
            <button
              type="button"
              onClick={handleDetectFromPlan}
              className="text-blue-700 font-semibold hover:underline flex items-center gap-1"
            >
              <RefreshCw size={12} /> Detectar carreras desde el plan de materias
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-2">
          {carreras.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">
              No hay carreras cargadas. Agrégalas manualmente o usa el botón de detección.
            </div>
          ) : (
            carreras.map((carrera, idx) => (
              <div
                key={carrera}
                className="flex items-center justify-between gap-2 p-3 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {editingIdx === idx ? (
                  <div className="flex-1 flex gap-2">
                    <input
                      autoFocus
                      className="flex-1 px-2 py-1 border border-blue-400 rounded text-sm outline-none"
                      value={editingVal}
                      onChange={(e) => setEditingVal(e.target.value)}
                    />
                    <button
                      onClick={() => handleSaveEdit(idx)}
                      className="p-1.5 bg-green-600 text-white rounded hover:bg-green-700"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      onClick={() => setEditingIdx(null)}
                      className="p-1.5 bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-slate-800 truncate">
                        {carrera}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {countMaterias(carrera)} materia(s) en catálogo
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => {
                          setEditingIdx(idx);
                          setEditingVal(carrera);
                        }}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                        title="Renombrar"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(carrera)}
                        className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"
                        title="Eliminar"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default CarrerasManager;