import React, { useState, useEffect } from 'react';
import { X, Settings, Hash } from 'lucide-react';
import { PERIODOS } from '../utils/constants';

export const ConfigPanel = ({
  opciones = { carreras: [] },
  seleccion,
  onChange,
  onConfirm,
  onCancel,
  isEditing = false,
}) => {
  const [tipo, setTipo] = useState(seleccion.tipo || 'regular');

  useEffect(() => {
    onChange('tipo', tipo);
  }, [tipo]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!String(seleccion.nombre || '').trim()) {
      alert('Ingresa el código o nombre del grupo (ej. 9II241).');
      return;
    }
    onConfirm();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div
          className={`p-4 flex justify-between items-center text-white shadow-md transition-colors ${
            tipo === 'regular' ? 'bg-[#F2BD1D]' : 'bg-purple-900'
          }`}
        >
          <h2 className="font-bold text-lg flex items-center gap-2 text-white">
            <Settings size={20} />
            {isEditing ? 'Editar Grupo' : 'Configurar Grupo'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="hover:bg-white/20 p-1 rounded-full transition-colors text-white"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Selector Facultad vs Servicio */}
          <div className="flex bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setTipo('regular')}
              className={`flex-1 py-2 text-sm font-bold rounded-md transition-all ${
                tipo === 'regular'
                  ? 'bg-white text-[#C89600] shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Facultad (FII)
            </button>
            <button
              type="button"
              onClick={() => setTipo('service')}
              className={`flex-1 py-2 text-sm font-bold rounded-md transition-all ${
                tipo === 'service'
                  ? 'bg-white text-purple-800 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Servicio / Externa
            </button>
          </div>

          {/* Código de Grupo */}
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase mb-1 flex items-center gap-1">
              <Hash size={13} /> Código de Grupo
            </label>
            <input
              autoFocus
              required
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#F2BD1D] outline-none font-mono font-bold text-base uppercase"
              placeholder={tipo === 'regular' ? 'Ej: 9II241' : 'Ej: 91R211'}
              value={seleccion.nombre || ''}
              onChange={(e) => onChange('nombre', e.target.value.toUpperCase())}
            />
          </div>

          {/* Carrera */}
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
              Carrera
            </label>
            {tipo === 'regular' && opciones.carreras?.length > 0 ? (
              <select
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none focus:ring-2 focus:ring-[#F2BD1D]"
                value={seleccion.carrera || ''}
                onChange={(e) => onChange('carrera', e.target.value)}
              >
                <option value="">-- Seleccionar carrera --</option>
                {opciones.carreras.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none focus:ring-2 focus:ring-purple-500"
                placeholder="Ej: LICENCIATURA EN REDES INFORMÁTICAS"
                value={seleccion.carrera || ''}
                onChange={(e) => onChange('carrera', e.target.value)}
              />
            )}
          </div>

          {/* Año y Periodo */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Año
              </label>
              <select
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none"
                value={seleccion.anio || '1'}
                onChange={(e) => onChange('anio', e.target.value)}
              >
                {['1', '2', '3', '4', '5'].map((a) => (
                  <option key={a} value={a}>
                    {a}° Año
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Periodo
              </label>
              <select
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none"
                value={seleccion.periodo || '1er Semestre'}
                onChange={(e) => onChange('periodo', e.target.value)}
              >
                {PERIODOS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Turno y Año Calendario */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Turno (Reporte)
              </label>
              <select
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none"
                value={seleccion.turno || 'Regular Diurno'}
                onChange={(e) => onChange('turno', e.target.value)}
              >
                <option value="Regular Diurno">Regular Diurno</option>
                <option value="Regular Vespertino">Regular Vespertino</option>
                <option value="Regular Nocturno">Regular Nocturno</option>
                <option value="Verano">Verano</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Año Calendario
              </label>
              <input
                type="text"
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none"
                placeholder="2027"
                value={seleccion.anioCalendario || ''}
                onChange={(e) => onChange('anioCalendario', e.target.value)}
              />
            </div>
          </div>

          {/* Facultad para encabezado de reporte */}
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
              Facultad en encabezado del PDF
            </label>
            <input
              type="text"
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-sm outline-none uppercase"
              placeholder="INGENIERÍA INDUSTRIAL"
              value={seleccion.facultad || ''}
              onChange={(e) => onChange('facultad', e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`px-5 py-2 rounded-lg text-sm font-bold text-white shadow transition-colors ${
                tipo === 'regular'
                  ? 'bg-[#D9A700] hover:bg-[#BE9100]'
                  : 'bg-purple-800 hover:bg-purple-900'
              }`}
            >
              {isEditing ? 'Guardar cambios' : 'Crear grupo'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default ConfigPanel;