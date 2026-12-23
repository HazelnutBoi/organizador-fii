import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { getMateriaColor } from '../utils/colors';
import { getMateriaKey } from '../utils/constants';

export const DraggableMateria = ({ materia, horasAsignadas = 0 }) => {
  const dragId = getMateriaKey(materia);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: dragId,
    data: { materia },
  });

  const bgAccent = getMateriaColor(materia.codigo);
  const style = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    borderLeftColor: bgAccent,
    opacity: isDragging ? 0.5 : 1,
  };

  const totalHoras = (Number(materia.horasT) || 0) + (Number(materia.horasL) || 0);
  const completa = totalHoras > 0 && horasAsignadas >= totalHoras;
  const excedida = totalHoras > 0 && horasAsignadas > totalHoras;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`border border-l-4 rounded-md p-2.5 mb-2 shadow-sm touch-none cursor-grab active:cursor-grabbing transition-shadow select-none ${
        excedida
          ? 'bg-red-50 border-red-200'
          : completa
          ? 'bg-green-50 border-green-200 opacity-75'
          : 'bg-white border-slate-200 hover:shadow-md'
      }`}
    >
      <div className="flex justify-between items-start gap-1">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
              {materia.codigo || 'S/C'}
            </span>
            {materia.esFII === false ? (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">
                Externa
              </span>
            ) : (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                FII
              </span>
            )}
          </div>
          <p className="font-bold text-xs text-slate-800 leading-tight mt-1">
            {materia.nombre}
          </p>
        </div>
        <GripVertical className="text-slate-300 shrink-0 mt-0.5" size={15} />
      </div>

      <div className="mt-2 flex gap-1.5 items-center flex-wrap">
        <span
          className="text-[10px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100 font-bold"
          title="Horas de Teoría"
        >
          T: {Number(materia.horasT) || 0}
        </span>
        {(Number(materia.horasL) || 0) > 0 && (
          <span
            className="text-[10px] bg-yellow-50 text-yellow-700 px-1.5 py-0.5 rounded border border-yellow-100 font-bold"
            title="Horas de Laboratorio"
          >
            L: {Number(materia.horasL) || 0}
          </span>
        )}
        <span
          className={`text-[10px] ml-auto font-bold ${
            excedida
              ? 'text-red-600'
              : completa
              ? 'text-green-600'
              : 'text-slate-500'
          }`}
        >
          {horasAsignadas} / {totalHoras} h
        </span>
      </div>
    </div>
  );
};

export default DraggableMateria;