import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { X, AlertTriangle, MapPin, Wifi, Layers } from 'lucide-react';
import { getMateriaColor } from '../utils/colors';

export const DroppableCell = ({
  id,
  asignacion,
  onRemove,
  onDocenteChange,
  onTipoChange,
  onSalonChange,
  posiblesDocentes = [],
  statusValidacion,
  conflictos,
  isOverloaded = false,
  esVirtual = false,
  esFusion = false,
  gruposFusionados = [],
}) => {
  const { isOver, setNodeRef } = useDroppable({ id });

  let cellBorder = 'border-slate-200';
  let cardStyle = {};
  let cardBgClass = '';

  if (asignacion?.materia) {
    if (statusValidacion === 'excedido' || conflictos?.docente) {
      cellBorder = 'border-red-500 ring-1 ring-red-500';
      cardBgClass = 'bg-red-100 border border-red-400';
    } else if (conflictos?.salon) {
      cellBorder = 'border-orange-500 ring-1 ring-orange-500';
      cardBgClass = 'bg-orange-100 border border-orange-400';
    } else if (esFusion) {
      cellBorder = 'border-purple-500 ring-1 ring-purple-400';
      cardBgClass = 'bg-purple-100 border border-purple-400';
    } else if (isOverloaded) {
      cellBorder = 'border-amber-400 ring-1 ring-amber-300';
      cardStyle = { backgroundColor: getMateriaColor(asignacion.materia.codigo) };
      cardBgClass = 'border border-amber-400';
    } else {
      cardStyle = { backgroundColor: getMateriaColor(asignacion.materia.codigo) };
      cardBgClass = 'border border-slate-300';
    }
  } else if (isOver) {
    cellBorder = 'ring-2 ring-emerald-500 bg-emerald-50 z-20';
  }

  return (
    <div
      ref={setNodeRef}
      className={`h-full min-h-[118px] w-full border transition-all p-1 relative flex flex-col justify-center ${
        isOver && !asignacion ? 'bg-emerald-50' : 'bg-white'
      } ${cellBorder}`}
    >
      {asignacion?.materia ? (
        <div
          style={cardStyle}
          className={`text-slate-900 text-[10px] p-1.5 rounded shadow-sm h-full w-full overflow-hidden relative group flex flex-col gap-1 ${cardBgClass}`}
        >
          {/* Botón eliminar */}
          <button
            type="button"
            onClick={() => onRemove(id)}
            onPointerDown={(e) => e.stopPropagation()}
            title="Quitar materia"
            className="absolute top-1 right-1 p-0.5 rounded bg-white/70 text-slate-500 opacity-0 group-hover:opacity-100 hover:bg-red-500 hover:text-white transition-all"
          >
            <X size={11} />
          </button>

          {/* Código y Nombre */}
          <div className="pr-4">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-mono font-bold text-[9px] bg-white/80 text-slate-800 px-1 rounded border border-slate-300/70">
                {asignacion.materia.codigo || 'S/C'}
              </span>
              {asignacion.materia.esFII === false && (
                <span className="text-[8px] font-bold px-1 rounded bg-purple-700 text-white">
                  EXT
                </span>
              )}
              {isOverloaded && (
                <span title="Este docente superó sus horas requeridas">
                  <AlertTriangle size={10} className="text-amber-700" />
                </span>
              )}
            </div>
            <div
              className="font-bold leading-tight text-[9.5px] text-slate-900 line-clamp-2 mt-0.5"
              title={`${asignacion.materia.codigo} - ${asignacion.materia.nombre}`}
            >
              {asignacion.materia.nombre}
            </div>
          </div>

          {/* Selector de docente */}
          <select
            className={`w-full rounded px-1 py-0.5 text-[9px] cursor-pointer outline-none border ${
              conflictos?.docente
                ? 'bg-red-50 border-red-400 text-red-900 font-bold'
                : isOverloaded
                ? 'bg-amber-50 border-amber-400 text-amber-950 font-semibold'
                : 'bg-white/85 border-slate-300 text-slate-800'
            }`}
            value={asignacion.docente?.id || ''}
            onChange={(e) => onDocenteChange(id, e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <option value="">-- Sin docente --</option>
            {posiblesDocentes.map((doc, idx) => (
              <option
                key={`${doc.id}-${idx}`}
                value={doc.id}
                disabled={Boolean(doc.disabled)}
                className={
                  doc.disabled
                    ? 'bg-slate-200 text-slate-500 font-bold'
                    : doc.ocupado
                    ? 'text-purple-700'
                    : 'text-slate-900'
                }
              >
                {doc.nombre}
              </option>
            ))}
          </select>

          {/* Selector de salón (autocompleta desde fii_salones, permite texto libre) */}
          <div className="flex items-center gap-1 bg-white/85 border border-slate-300 rounded px-1 py-0.5">
            {esVirtual ? (
              <Wifi size={9} className="text-teal-700 shrink-0" title="Salón virtual" />
            ) : (
              <MapPin size={9} className="text-slate-500 shrink-0" />
            )}
            <input
              type="text"
              list="salones-datalist"
              placeholder="Salón o VIRTUAL..."
              className="w-full bg-transparent border-none text-slate-900 placeholder-slate-400 text-[9px] p-0 outline-none uppercase"
              value={asignacion.salon || ''}
              onChange={(e) => onSalonChange(id, e.target.value)}
              onPointerDown={(e) => e.stopPropagation()}
            />
            {esVirtual && (
              <span className="text-[7px] font-bold bg-teal-100 text-teal-800 px-1 rounded shrink-0">
                VIR
              </span>
            )}
          </div>

          {/* Avisos de conflicto o fusión */}
          {conflictos?.docente && (
            <div
              className="text-[8px] bg-red-600 text-white px-1 py-0.5 rounded font-bold truncate"
              title={`Choque docente con: ${conflictos.docenteDetalle}`}
            >
              Choque doc.: {conflictos.docenteDetalle}
            </div>
          )}
          {conflictos?.salon && (
            <div
              className="text-[8px] bg-orange-600 text-white px-1 py-0.5 rounded font-bold truncate"
              title={`Salón ocupado por: ${conflictos.salonDetalle}`}
            >
              Choque salón: {conflictos.salonDetalle}
            </div>
          )}
          {esFusion && !conflictos?.docente && (
            <div
              className="text-[8px] bg-purple-700 text-white px-1 py-0.5 rounded font-bold truncate flex items-center gap-0.5"
              title={`Fusión con: ${gruposFusionados.join(', ')}`}
            >
              <Layers size={8} /> Fusión: {gruposFusionados.join(', ')}
            </div>
          )}

          {/* Toggle Teoría / Laboratorio */}
          <div className="flex gap-1 mt-auto pt-0.5">
            <button
              type="button"
              onClick={() => onTipoChange(id, 'T')}
              onPointerDown={(e) => e.stopPropagation()}
              className={`flex-1 flex justify-center py-0.5 rounded text-[8.5px] font-bold border transition-colors ${
                asignacion.tipo !== 'L'
                  ? 'bg-blue-700 text-white border-blue-800'
                  : 'bg-white/60 text-slate-600 border-slate-300 hover:bg-white'
              }`}
            >
              T
            </button>
            {(Number(asignacion.materia.horasL) || 0) > 0 && (
              <button
                type="button"
                onClick={() => onTipoChange(id, 'L')}
                onPointerDown={(e) => e.stopPropagation()}
                className={`flex-1 flex justify-center py-0.5 rounded text-[8.5px] font-bold border transition-colors ${
                  asignacion.tipo === 'L'
                    ? 'bg-yellow-400 text-yellow-950 border-yellow-600'
                    : 'bg-white/60 text-slate-600 border-slate-300 hover:bg-white'
                }`}
              >
                L
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="h-full w-full flex items-center justify-center text-slate-300 text-xs select-none">
          +
        </div>
      )}
    </div>
  );
};

export default DroppableCell;