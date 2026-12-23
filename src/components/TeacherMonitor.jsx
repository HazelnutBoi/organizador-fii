import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  FileSpreadsheet,
  FileText,
  Download,
  AlertTriangle,
  Users,
} from 'lucide-react';
import {
  buildProfessorHoursRows,
  downloadTeacherSchedule,
  downloadAllTeachersPDF,
  downloadProfessorHoursReport,
  downloadFIIReport,
} from '../utils/exporters';
import {
  cleanText,
  normalizeCode,
  parseCellId,
  bloquesHorarios,
  safeStr,
} from '../utils/constants';

export const TeacherMonitor = ({
  docentes = [],
  tabsPeriodo = [],
  planEstudios = [],
  activePeriodo = '1er Semestre',
  reportMeta = {},
  onUpdateDocenteTope,
  onClose,
}) => {
  const [vista, setVista] = useState('horas');
  const [search, setSearch] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todos');

  const rows = useMemo(
    () => buildProfessorHoursRows(docentes, tabsPeriodo),
    [docentes, tabsPeriodo]
  );

  const filteredRows = useMemo(() => {
    const q = cleanText(search);
    return rows.filter((r) => {
      if (filtroEstado === 'con_carga' && r.horasAsignadas === 0 && r.horasRequeridas === 0)
        return false;
      if (
        filtroEstado !== 'todos' &&
        filtroEstado !== 'con_carga' &&
        r.estado !== filtroEstado
      )
        return false;
      if (!q) return true;
      return (
        cleanText(r.nombre).includes(q) ||
        cleanText(r.cedula).includes(q) ||
        cleanText(r.cursosResumen).includes(q)
      );
    });
  }, [rows, search, filtroEstado]);

  // Materias sin asignar docente — ESTRICTAMENTE FII y excluyendo grupos 'service'
  const unassignedFII = useMemo(() => {
    const items = [];
    tabsPeriodo.forEach((tab) => {
      if (tab?.tipo === 'service') return;
      Object.entries(tab?.horario || {}).forEach(([cellId, asig]) => {
        if (!asig?.materia) return;
        if (asig.docente?.id) return;

        const cod = normalizeCode(asig.materia.codigo);
        const car = cleanText(tab?.config?.carrera);
        const matchExact = planEstudios.find(
          (m) => normalizeCode(m?.codigo) === cod && (!car || cleanText(m?.carrera) === car)
        );
        const refMat =
          matchExact || planEstudios.find((m) => normalizeCode(m?.codigo) === cod);
        const esFII = refMat ? refMat.esFII !== false : asig.materia.esFII !== false;
        if (!esFII) return;

        const parsed = parseCellId(cellId);
        const bloque = bloquesHorarios.find((b) => b.id === parsed.bloqueId);
        items.push({
          key: `${tab.id}-${cellId}`,
          grupo: safeStr(tab.nombre),
          carrera: safeStr(tab.config?.carrera || ''),
          codigo: cod,
          materia: safeStr(asig.materia.nombre),
          tipo: asig.tipo === 'L' ? 'L' : 'T',
          dia: parsed.dia,
          diaIndex: parsed.diaIndex,
          bloqueIndex: parsed.bloqueIndex,
          hora: bloque ? `${bloque.inicio} - ${bloque.fin}` : '??',
          salon: safeStr(asig.salon || 'S/A'),
        });
      });
    });

    return items.sort(
      (a, b) =>
        a.grupo.localeCompare(b.grupo) ||
        a.diaIndex - b.diaIndex ||
        a.bloqueIndex - b.bloqueIndex
    );
  }, [tabsPeriodo, planEstudios]);

  const kpis = useMemo(() => {
    const totalAsig = rows.reduce((a, r) => a + r.horasAsignadas, 0);
    const totalReq = rows.reduce((a, r) => a + r.horasRequeridas, 0);
    return {
      totalDocs: rows.length,
      completos: rows.filter((r) => r.estado === 'Completo').length,
      faltan: rows.filter((r) => r.estado === 'Faltan horas').length,
      excedidos: rows.filter((r) => r.estado === 'Excedido').length,
      totalAsig,
      totalReq,
      dif: totalAsig - totalReq,
    };
  }, [rows]);

  const getDocById = (id) => docentes.find((d) => String(d.id) === String(id));

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2">
            <Users size={22} />
            <div>
              <h2 className="text-lg font-bold">
                Monitor Docente y Reportes — {activePeriodo}
              </h2>
              <p className="text-xs text-slate-300">
                Comparativa de horas asignadas vs. requeridas y pendientes FII
              </p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-1 rounded-full">
            <X size={20} />
          </button>
        </div>

        {/* KPIs */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 md:grid-cols-6 gap-2 text-center">
          <div className="bg-white border border-slate-200 rounded-lg p-2">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Asignadas</p>
            <p className="text-lg font-bold text-blue-700">{kpis.totalAsig} h</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Requeridas</p>
            <p className="text-lg font-bold text-slate-800">{kpis.totalReq} h</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Diferencia</p>
            <p
              className={`text-lg font-bold ${
                kpis.dif < 0
                  ? 'text-red-600'
                  : kpis.dif > 0
                  ? 'text-amber-600'
                  : 'text-emerald-600'
              }`}
            >
              {kpis.dif > 0 ? `+${kpis.dif}` : kpis.dif} h
            </p>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
            <p className="text-[10px] font-bold text-emerald-700 uppercase">Completos</p>
            <p className="text-lg font-bold text-emerald-800">{kpis.completos}</p>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-2">
            <p className="text-[10px] font-bold text-red-700 uppercase">Faltan horas</p>
            <p className="text-lg font-bold text-red-800">{kpis.faltan}</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-2">
            <p className="text-[10px] font-bold text-amber-700 uppercase">Sin asignar FII</p>
            <p className="text-lg font-bold text-amber-800">{unassignedFII.length}</p>
          </div>
        </div>

        {/* Pestañas y acciones de exportación */}
        <div className="p-3 border-b border-slate-200 flex flex-wrap gap-2 justify-between items-center">
          <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-bold">
            <button
              onClick={() => setVista('horas')}
              className={`px-3 py-1.5 rounded-md ${
                vista === 'horas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Horas por Docente ({rows.length})
            </button>
            <button
              onClick={() => setVista('sin_asignar')}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1 ${
                vista === 'sin_asignar'
                  ? 'bg-white text-red-700 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <AlertTriangle size={13} /> Sin Asignar FII ({unassignedFII.length})
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() =>
                downloadProfessorHoursReport(docentes, tabsPeriodo, activePeriodo, 'excel', {
                  reportMeta,
                })
              }
              className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg text-xs font-bold hover:bg-emerald-800 flex items-center gap-1"
            >
              <FileSpreadsheet size={13} /> Horas (Excel)
            </button>
            <button
              onClick={() =>
                downloadProfessorHoursReport(docentes, tabsPeriodo, activePeriodo, 'pdf', {
                  reportMeta,
                })
              }
              className="px-2.5 py-1.5 bg-blue-700 text-white rounded-lg text-xs font-bold hover:bg-blue-800 flex items-center gap-1"
            >
              <FileText size={13} /> Horas (PDF)
            </button>
            <button
              onClick={() =>
                downloadAllTeachersPDF(docentes, tabsPeriodo, {
                  reportMeta,
                  periodo: activePeriodo,
                  onlyWithLoad: true,
                })
              }
              className="px-2.5 py-1.5 bg-indigo-700 text-white rounded-lg text-xs font-bold hover:bg-indigo-800 flex items-center gap-1"
            >
              <Download size={13} /> Todos los Horarios (PDF)
            </button>
            <button
              onClick={() =>
                downloadFIIReport(tabsPeriodo, planEstudios, docentes, activePeriodo, {
                  reportMeta,
                })
              }
              className="px-2.5 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 flex items-center gap-1"
            >
              <FileSpreadsheet size={13} /> Reporte FII Multi-hoja
            </button>
          </div>
        </div>

        {/* Contenido */}
        {vista === 'horas' ? (
          <>
            <div className="p-2.5 border-b border-slate-200 flex flex-wrap gap-2 items-center bg-white">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar docente, cédula o curso..."
                  className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
              >
                <option value="todos">Todos los docentes</option>
                <option value="con_carga">Solo con carga o meta</option>
                <option value="Faltan horas">Faltan horas</option>
                <option value="Excedido">Excedido</option>
                <option value="Completo">Completo</option>
                <option value="Sin meta definida">Sin meta definida</option>
              </select>
            </div>

            <div className="overflow-y-auto flex-1">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 sticky top-0 text-slate-700 border-b border-slate-300">
                  <tr>
                    <th className="p-2">Docente</th>
                    <th className="p-2 text-center">Teo</th>
                    <th className="p-2 text-center">Lab</th>
                    <th className="p-2 text-center">Asignadas</th>
                    <th className="p-2 text-center">Requeridas</th>
                    <th className="p-2 text-center">Diferencia</th>
                    <th className="p-2 text-center">Estado</th>
                    <th className="p-2">Cursos / Grupos</th>
                    <th className="p-2 text-center">Horario</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((r) => {
                    const docObj = getDocById(r.id);
                    const difColor =
                      r.horasRequeridas === 0
                        ? 'text-slate-500'
                        : r.diferencia < 0
                        ? 'text-red-600'
                        : r.diferencia > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700';

                    return (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="p-2">
                          <div className="font-bold text-slate-800">{r.nombre}</div>
                          <div className="text-[10px] text-slate-500">
                            {r.cedula || 'Sin cédula'}
                            {r.dedicacion ? ` · ${r.dedicacion}` : ''}
                          </div>
                        </td>
                        <td className="p-2 text-center">{r.horasTeo}</td>
                        <td className="p-2 text-center">{r.horasLab}</td>
                        <td className="p-2 text-center font-bold text-blue-700">
                          {r.horasAsignadas}
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min="0"
                            className="w-14 text-center px-1 py-0.5 border border-amber-300 bg-amber-50 rounded font-bold text-amber-950"
                            value={r.horasRequeridas}
                            onChange={(e) =>
                              onUpdateDocenteTope(r.id, Number(e.target.value) || 0)
                            }
                            title="Editar horas requeridas"
                          />
                        </td>
                        <td className={`p-2 text-center font-bold ${difColor}`}>
                          {r.horasRequeridas > 0
                            ? `${r.diferencia > 0 ? '+' : ''}${r.diferencia}`
                            : '—'}
                        </td>
                        <td className="p-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              r.estado === 'Completo'
                                ? 'bg-emerald-100 text-emerald-800'
                                : r.estado === 'Faltan horas'
                                ? 'bg-red-100 text-red-700'
                                : r.estado === 'Excedido'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {r.estado}
                          </span>
                        </td>
                        <td className="p-2 text-[10.5px] text-slate-600 max-w-[230px]">
                          {r.cursosResumen || '—'}
                        </td>
                        <td className="p-2 text-center">
                          {docObj && (
                            <div className="flex justify-center gap-1">
                              <button
                                onClick={() =>
                                  downloadTeacherSchedule(docObj, tabsPeriodo, 'pdf', {
                                    reportMeta,
                                    periodo: activePeriodo,
                                  })
                                }
                                className="px-1.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded text-[10px] font-bold hover:bg-blue-100"
                                title="PDF oficial UTP"
                              >
                                PDF
                              </button>
                              <button
                                onClick={() =>
                                  downloadTeacherSchedule(docObj, tabsPeriodo, 'excel', {
                                    reportMeta,
                                    periodo: activePeriodo,
                                  })
                                }
                                className="px-1.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[10px] font-bold hover:bg-emerald-100"
                                title="Excel"
                              >
                                XLS
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-10 text-center text-slate-400">
                        Sin docentes que coincidan con el filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="overflow-y-auto flex-1">
            <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
              Esta vista muestra <strong>únicamente</strong> bloques sin profesor asignado de materias pertenecientes a la <strong>Facultad de Ingeniería Industrial (FII)</strong> en grupos regulares (se excluyen grupos de servicio).
            </div>
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 sticky top-0 text-slate-700 border-b border-slate-300">
                <tr>
                  <th className="p-2">Grupo (FII)</th>
                  <th className="p-2">Carrera</th>
                  <th className="p-2">Código</th>
                  <th className="p-2">Materia</th>
                  <th className="p-2 text-center">Tipo</th>
                  <th className="p-2">Día</th>
                  <th className="p-2">Hora</th>
                  <th className="p-2">Salón</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unassignedFII.map((item) => (
                  <tr key={item.key} className="hover:bg-red-50/40">
                    <td className="p-2 font-mono font-bold text-slate-900">{item.grupo}</td>
                    <td className="p-2 text-slate-600">{item.carrera}</td>
                    <td className="p-2 font-mono font-bold text-blue-800">{item.codigo}</td>
                    <td className="p-2 font-medium text-slate-800">{item.materia}</td>
                    <td className="p-2 text-center font-bold">{item.tipo}</td>
                    <td className="p-2">{item.dia}</td>
                    <td className="p-2">{item.hora}</td>
                    <td className="p-2 font-mono">{item.salon}</td>
                  </tr>
                ))}
                {unassignedFII.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-emerald-700 font-semibold">
                      Todas las materias FII de {activePeriodo} tienen docente asignado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default TeacherMonitor;