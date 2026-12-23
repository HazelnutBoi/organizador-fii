import React, { useState, useMemo, useEffect } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  Plus,
  X,
  Users,
  BookOpen,
  Building,
  GraduationCap,
  RotateCcw,
  FileSpreadsheet,
  FileText,
  Settings,
  Copy,
  Trash2,
  Edit,
  Search,
  Calendar,
  BarChart2,
  CheckCircle,
} from 'lucide-react';

import { usePersistentState } from './hooks/usePersistentState';
import {
  dias,
  diasReporte,
  bloquesHorarios,
  PERIODOS,
  DEFAULT_REPORT_META,
  safeStr,
  cleanText,
  normalizeCode,
  getMateriaKey,
  isVirtualSalonName,
  getDocentePreferredMaterias,
} from './utils/constants';
import {
  computeTeacherLoad,
  downloadGroupSchedule,
  downloadFIIReport,
} from './utils/exporters';

import { ErrorBoundary } from './components/ErrorBoundary';
import { DraggableMateria } from './components/DraggableMateria';
import { DroppableCell } from './components/DroppableCell';
import { ConfigPanel } from './components/ConfigPanel';
import { CarrerasManager } from './components/CarrerasManager';
import { SalonesManager } from './components/SalonesManager';
import { MateriasManager } from './components/MateriasManager';
import { DocentesManager } from './components/DocentesManager';
import { TeacherMonitor } from './components/TeacherMonitor';

const getTabPeriodo = (tab) => tab?.periodo || '1er Semestre';

function OrganizadorApp() {
  // Estados persistentes en Firebase Realtime Database
  const [tabs, setTabs, loadingTabs] = usePersistentState('fii_tabs', []);
  const [docentes, setDocentes, loadingDocentes] = usePersistentState('fii_docentes', []);
  const [planEstudios, setPlanEstudios, loadingMaterias] = usePersistentState('fii_materias', []);
  const [carreras, setCarreras] = usePersistentState('fii_carreras', []);
  const [salones, setSalones] = usePersistentState('fii_salones', []);
  const [reportMeta, setReportMeta] = usePersistentState('fii_report_meta', DEFAULT_REPORT_META);
  const [activePeriodo, setActivePeriodo] = usePersistentState('fii_active_periodo', '1er Semestre');
  const [activeTabId, setActiveTabId] = usePersistentState('fii_active_tab', null);

  // Estados de interfaz
  const [modal, setModal] = useState(null); // 'config' | 'edit_config' | 'docentes' | 'materias' | 'salones' | 'carreras' | 'monitor' | 'reset' | 'meta'
  const [activeDragMateria, setActiveDragMateria] = useState(null);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [showAllPlan, setShowAllPlan] = useState(false);
  const [showDomingo, setShowDomingo] = useState(false);
  const [customMat, setCustomMat] = useState({ codigo: '', nombre: '', horasT: 3, horasL: 0, esFII: true });
  const [resetMode, setResetMode] = useState('unassign_teachers'); // 'unassign_teachers' | 'clear_grids' | 'delete_tabs'
  const [resetClearPrefs, setResetClearPrefs] = useState(false);

  const [configDraft, setConfigDraft] = useState({
    tipo: 'regular',
    nombre: '',
    carrera: '',
    anio: '1',
    periodo: '1er Semestre',
    turno: 'Regular Diurno',
    facultad: DEFAULT_REPORT_META.facultad,
    anioCalendario: DEFAULT_REPORT_META.anioCalendario,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // Pestañas del semestre activo
  const tabsPeriodo = useMemo(
    () => (Array.isArray(tabs) ? tabs.filter((t) => getTabPeriodo(t) === activePeriodo) : []),
    [tabs, activePeriodo]
  );

  // Asegurar pestaña activa válida dentro del semestre
  useEffect(() => {
    if (loadingTabs) return;
    if (tabsPeriodo.length === 0) {
      if (activeTabId !== null) setActiveTabId(null);
      return;
    }
    const exists = tabsPeriodo.some((t) => safeStr(t.id) === safeStr(activeTabId));
    if (!exists) setActiveTabId(tabsPeriodo[0].id);
  }, [tabsPeriodo, activeTabId, loadingTabs, setActiveTabId]);

  const activeTab = useMemo(
    () => tabsPeriodo.find((t) => safeStr(t.id) === safeStr(activeTabId)) || null,
    [tabsPeriodo, activeTabId]
  );

  const diasVisibles = showDomingo ? diasReporte : dias;

  const carrerasUnicas = useMemo(() => {
    const map = new Map();
    (Array.isArray(carreras) ? carreras : []).forEach((c) => {
      if (c) map.set(cleanText(c), c);
    });
    (Array.isArray(planEstudios) ? planEstudios : []).forEach((m) => {
      if (m?.carrera) map.set(cleanText(m.carrera), m.carrera);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [carreras, planEstudios]);

  // Mapa rápido de salones virtuales
  const virtualSalonNames = useMemo(() => {
    const set = new Set();
    (Array.isArray(salones) ? salones : []).forEach((s) => {
      if (s?.esVirtual && s?.nombre) set.add(cleanText(s.nombre));
    });
    return set;
  }, [salones]);

  const checkEsVirtual = (salonStr) => {
    const c = cleanText(salonStr);
    if (!c) return false;
    return virtualSalonNames.has(c) || isVirtualSalonName(salonStr);
  };

  // Estadísticas globales de carga docente en el semestre activo (sin split('-'))
  const teacherStatsMap = useMemo(() => {
    const map = new Map();
    (Array.isArray(docentes) ? docentes : []).forEach((d) => {
      const load = computeTeacherLoad(d, tabsPeriodo);
      map.set(safeStr(d.id), load);
    });
    return map;
  }, [docentes, tabsPeriodo]);

  // Detección de conflictos y fusiones por celda en el semestre activo
  const slotOccupancy = useMemo(() => {
    // cellId -> array de { tabId, tabNombre, docenteId, codigo, salon, esVirtual }
    const byCell = new Map();
    tabsPeriodo.forEach((tab) => {
      Object.entries(tab?.horario || {}).forEach(([cellId, asig]) => {
        if (!asig?.materia) return;
        if (!byCell.has(cellId)) byCell.set(cellId, []);
        byCell.get(cellId).push({
          tabId: safeStr(tab.id),
          tabNombre: safeStr(tab.nombre),
          docenteId: safeStr(asig.docente?.id),
          codigo: normalizeCode(asig.materia.codigo),
          salon: cleanText(asig.salon),
          esVirtual: checkEsVirtual(asig.salon),
        });
      });
    });
    return byCell;
  }, [tabsPeriodo, virtualSalonNames]);

  // Materias del panel lateral filtradas para la pestaña activa
  const sidebarMaterias = useMemo(() => {
    const customList = Array.isArray(activeTab?.customMaterias)
      ? activeTab.customMaterias
      : [];
    const base = showAllPlan || !activeTab || activeTab.tipo === 'service'
      ? planEstudios
      : planEstudios.filter((m) => {
          const matchCarrera =
            !activeTab.config?.carrera ||
            cleanText(m.carrera) === cleanText(activeTab.config.carrera);
          const matchAnio =
            !activeTab.config?.anio ||
            String(m.anio) === String(activeTab.config.anio);
          const semVal = cleanText(m.semestre);
          const matchSem =
            !semVal ||
            semVal === '0' ||
            (activePeriodo === 'Verano' && semVal.includes('verano')) ||
            (activePeriodo === '1er Semestre' && semVal === '1') ||
            (activePeriodo === '2do Semestre' && semVal === '2');
          return matchCarrera && matchAnio && matchSem;
        });

    const combined = [...customList, ...base];
    const q = cleanText(sidebarSearch);
    const seen = new Set();
    return combined.filter((m) => {
      const k = getMateriaKey(m);
      if (seen.has(k)) return false;
      seen.add(k);
      if (!q) return true;
      return cleanText(m.codigo).includes(q) || cleanText(m.nombre).includes(q);
    });
  }, [activeTab, planEstudios, showAllPlan, sidebarSearch, activePeriodo]);

  // Horas ya asignadas de cada código dentro de la pestaña activa
  const horasAsignadasEnTab = useMemo(() => {
    const map = {};
    if (!activeTab?.horario) return map;
    Object.values(activeTab.horario).forEach((asig) => {
      if (!asig?.materia) return;
      const c = normalizeCode(asig.materia.codigo);
      map[c] = (map[c] || 0) + 1;
    });
    return map;
  }, [activeTab]);

  // Opciones de docentes para una celda específica (preferidos del semestre primero)
  const buildPosiblesDocentes = (cellId, asig) => {
    const codMat = normalizeCode(asig?.materia?.codigo);
    const othersInCell = (slotOccupancy.get(cellId) || []).filter(
      (o) => o.tabId !== safeStr(activeTab?.id)
    );

    const preferidos = [];
    const otros = [];

    [...docentes]
      .sort((a, b) => safeStr(a.nombre).localeCompare(safeStr(b.nombre)))
      .forEach((d) => {
        const prefs = getDocentePreferredMaterias(d, activePeriodo);
        const esPreferido = prefs.some((p) => normalizeCode(p.codigo) === codMat);
        const stats = teacherStatsMap.get(safeStr(d.id));
        const busyInfo = othersInCell.filter((o) => o.docenteId && o.docenteId === safeStr(d.id));

        let label = d.nombre;
        if (stats && stats.horasRequeridas > 0) {
          label += ` (${stats.totalGeneral}/${stats.horasRequeridas}h)`;
        } else if (stats && stats.totalGeneral > 0) {
          label += ` (${stats.totalGeneral}h)`;
        }

        let ocupado = false;
        if (busyInfo.length > 0) {
          const sameCourse = busyInfo.every((b) => b.codigo === codMat);
          const groups = busyInfo.map((b) => b.tabNombre).join(', ');
          label += sameCourse ? ` [Fusión: ${groups}]` : ` [Choque: ${groups}]`;
          ocupado = true;
        }

        const opt = { id: d.id, nombre: label, disabled: false, ocupado };
        if (esPreferido) preferidos.push(opt);
        else otros.push(opt);
      });

    const list = [];
    if (preferidos.length > 0) {
      list.push({ id: '__sep_pref', nombre: `— Preferidos (${activePeriodo}) —`, disabled: true });
      list.push(...preferidos);
    }
    if (otros.length > 0) {
      list.push({ id: '__sep_otros', nombre: '— Otros docentes —', disabled: true });
      list.push(...otros);
    }
    return list;
  };

  // Mutaciones del grupo activo
  const updateActiveTab = (updater) => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) => (safeStr(t.id) === safeStr(activeTab.id) ? updater(t) : t))
    );
  };

  const handleOpenNewGroup = () => {
    setConfigDraft({
      tipo: 'regular',
      nombre: '',
      carrera: carrerasUnicas[0] || '',
      anio: '1',
      periodo: activePeriodo,
      turno: activePeriodo === 'Verano' ? 'Verano' : 'Regular Diurno',
      facultad: reportMeta?.facultad || DEFAULT_REPORT_META.facultad,
      anioCalendario: reportMeta?.anioCalendario || DEFAULT_REPORT_META.anioCalendario,
    });
    setModal('config');
  };

  const handleOpenEditGroup = () => {
    if (!activeTab) return;
    setConfigDraft({
      tipo: activeTab.tipo || 'regular',
      nombre: activeTab.nombre || '',
      carrera: activeTab.config?.carrera || '',
      anio: activeTab.config?.anio || '1',
      periodo: getTabPeriodo(activeTab),
      turno: activeTab.config?.turno || 'Regular Diurno',
      facultad: activeTab.config?.facultad || reportMeta?.facultad || DEFAULT_REPORT_META.facultad,
      anioCalendario: activeTab.config?.anioCalendario || reportMeta?.anioCalendario || DEFAULT_REPORT_META.anioCalendario,
    });
    setModal('edit_config');
  };

  const handleConfirmGroup = () => {
    if (modal === 'edit_config' && activeTab) {
      updateActiveTab((t) => ({
        ...t,
        nombre: configDraft.nombre.trim().toUpperCase(),
        tipo: configDraft.tipo,
        periodo: configDraft.periodo,
        config: {
          carrera: configDraft.carrera,
          anio: configDraft.anio,
          turno: configDraft.turno,
          facultad: configDraft.facultad || reportMeta.facultad,
          anioCalendario: configDraft.anioCalendario || reportMeta.anioCalendario,
        },
      }));
      if (configDraft.periodo !== activePeriodo) setActivePeriodo(configDraft.periodo);
    } else {
      const newTab = {
        id: `tab_${Date.now()}`,
        nombre: configDraft.nombre.trim().toUpperCase(),
        tipo: configDraft.tipo,
        periodo: configDraft.periodo,
        config: {
          carrera: configDraft.carrera,
          anio: configDraft.anio,
          turno: configDraft.turno,
          facultad: configDraft.facultad || reportMeta.facultad,
          anioCalendario: configDraft.anioCalendario || reportMeta.anioCalendario,
        },
        horario: {},
        customMaterias: [],
      };
      setTabs((prev) => [...prev, newTab]);
      setActivePeriodo(configDraft.periodo);
      setActiveTabId(newTab.id);
    }
    setModal(null);
  };

  const handleDuplicateGroup = () => {
    if (!activeTab) return;
    const copy = {
      ...activeTab,
      id: `tab_${Date.now()}`,
      nombre: `${activeTab.nombre}_COPIA`,
      horario: JSON.parse(JSON.stringify(activeTab.horario || {})),
      customMaterias: JSON.parse(JSON.stringify(activeTab.customMaterias || [])),
    };
    setTabs((prev) => [...prev, copy]);
    setActiveTabId(copy.id);
  };

  const handleDeleteGroup = (tab) => {
    if (!window.confirm(`¿Eliminar el grupo "${tab.nombre}" y todo su horario?`)) return;
    setTabs((prev) => prev.filter((t) => safeStr(t.id) !== safeStr(tab.id)));
  };

  const handleRemoveCell = (cellId) => {
    updateActiveTab((t) => {
      const h = { ...(t.horario || {}) };
      delete h[cellId];
      return { ...t, horario: h };
    });
  };

  const handleDocenteChange = (cellId, docenteId) => {
    const doc = docentes.find((d) => safeStr(d.id) === safeStr(docenteId));
    updateActiveTab((t) => {
      const cell = t.horario?.[cellId];
      if (!cell) return t;
      return {
        ...t,
        horario: {
          ...t.horario,
          [cellId]: {
            ...cell,
            docente: doc ? { id: doc.id, nombre: doc.nombre } : null,
          },
        },
      };
    });
  };

  const handleTipoChange = (cellId, tipo) => {
    updateActiveTab((t) => {
      const cell = t.horario?.[cellId];
      if (!cell) return t;
      return { ...t, horario: { ...t.horario, [cellId]: { ...cell, tipo } } };
    });
  };

  const handleSalonChange = (cellId, salonVal) => {
    const salonUpper = salonVal.toUpperCase();
    updateActiveTab((t) => {
      const cell = t.horario?.[cellId];
      if (!cell) return t;
      return { ...t, horario: { ...t.horario, [cellId]: { ...cell, salon: salonUpper } } };
    });
  };

  const handleAddCustomMateria = (e) => {
    e.preventDefault();
    if (!activeTab) return;
    const codigo = normalizeCode(customMat.codigo);
    const nombre = customMat.nombre.trim().toUpperCase();
    if (!codigo || !nombre) return;
    const entry = {
      codigo,
      nombre,
      carrera: activeTab.config?.carrera || 'Servicio',
      anio: activeTab.config?.anio || '1',
      semestre: activePeriodo === 'Verano' ? 'VERANO' : activePeriodo === '2do Semestre' ? '2' : '1',
      horasT: Number(customMat.horasT) || 0,
      horasL: Number(customMat.horasL) || 0,
      esFII: Boolean(customMat.esFII),
    };
    updateActiveTab((t) => ({
      ...t,
      customMaterias: [...(t.customMaterias || []), entry],
    }));
    setCustomMat({ codigo: '', nombre: '', horasT: 3, horasL: 0, esFII: true });
  };

  const handleUpdateDocenteTope = (docenteId, newTope) => {
    setDocentes((prev) =>
      prev.map((d) =>
        safeStr(d.id) === safeStr(docenteId) ? { ...d, horasTope: newTope } : d
      )
    );
  };

  // Drag & Drop handlers
  const handleDragStart = (event) => {
    setActiveDragMateria(event.active?.data?.current?.materia || null);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDragMateria(null);
    if (!over || !activeTab) return;
    const materia = active.data?.current?.materia;
    const cellId = over.id;
    if (!materia || !cellId) return;

    const existing = activeTab.horario?.[cellId];
    if (
      existing &&
      !window.confirm(
        `Esta celda ya tiene "${existing.materia.codigo} - ${existing.materia.nombre}". ¿Reemplazarla?`
      )
    ) {
      return;
    }

    updateActiveTab((t) => ({
      ...t,
      horario: {
        ...(t.horario || {}),
        [cellId]: {
          materia: {
            codigo: normalizeCode(materia.codigo),
            nombre: materia.nombre,
            horasT: Number(materia.horasT) || 0,
            horasL: Number(materia.horasL) || 0,
            codHora: materia.codHora || '',
            esFII: materia.esFII !== false,
            carrera: materia.carrera || '',
          },
          docente: null,
          tipo: (Number(materia.horasT) || 0) > 0 ? 'T' : 'L',
          salon: '',
        },
      },
    }));
  };

  // Reinicio por semestre
  const handleExecuteResetSemester = () => {
    const label =
      resetMode === 'unassign_teachers'
        ? 'quitar únicamente los docentes asignados'
        : resetMode === 'clear_grids'
        ? 'vaciar todos los horarios (conservando pestañas)'
        : 'eliminar TODOS los grupos y horarios';

    if (
      !window.confirm(
        `Confirmar reinicio de "${activePeriodo}": se va a ${label}${
          resetClearPrefs ? ' y limpiar las preferencias docentes de este semestre' : ''
        }. Los demás semestres no se verán afectados.`
      )
    ) {
      return;
    }

    if (resetMode === 'unassign_teachers') {
      setTabs((prev) =>
        prev.map((t) => {
          if (getTabPeriodo(t) !== activePeriodo) return t;
          const newHorario = {};
          Object.entries(t.horario || {}).forEach(([k, asig]) => {
            newHorario[k] = { ...asig, docente: null };
          });
          return { ...t, horario: newHorario };
        })
      );
    } else if (resetMode === 'clear_grids') {
      setTabs((prev) =>
        prev.map((t) =>
          getTabPeriodo(t) === activePeriodo ? { ...t, horario: {} } : t
        )
      );
    } else if (resetMode === 'delete_tabs') {
      setTabs((prev) => prev.filter((t) => getTabPeriodo(t) !== activePeriodo));
      setActiveTabId(null);
    }

    if (resetClearPrefs) {
      setDocentes((prev) =>
        prev.map((d) => {
          const prefs = { ...(d.preferenciasPorSemestre || {}) };
          delete prefs[activePeriodo];
          return { ...d, preferenciasPorSemestre: prefs };
        })
      );
    }

    setModal(null);
  };

  if (loadingTabs || loadingDocentes || loadingMaterias) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-600">
            Sincronizando horarios con Firebase...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Datalist global de salones para autocompletar en todas las celdas */}
      <datalist id="salones-datalist">
        {salones.map((s) => (
          <option key={s.id} value={s.nombre}>
            {s.esVirtual ? 'VIRTUAL' : s.edificio || 'Presencial'}
          </option>
        ))}
      </datalist>

      {/* Barra superior */}
      <header className="bg-slate-900 text-white px-4 py-2.5 shadow-md flex flex-wrap gap-2 items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <h1 className="font-bold text-base leading-tight text-[#F2BD1D]">
              Organizador de Horarios FII — UTP
            </h1>
            <p className="text-[10px] text-slate-300">
              {reportMeta.sede} · {reportMeta.facultad}
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-800 px-2 py-1 rounded-lg border border-slate-700">
            <Calendar size={14} className="text-[#F2BD1D]" />
            <select
              value={activePeriodo}
              onChange={(e) => setActivePeriodo(e.target.value)}
              className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer"
            >
              {PERIODOS.map((p) => (
                <option key={p} value={p} className="text-slate-900">
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 items-center">
          <button
            onClick={() => setModal('materias')}
            className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-600 rounded-lg text-xs font-bold flex items-center gap-1"
          >
            <BookOpen size={14} /> Materias
          </button>
          <button
            onClick={() => setModal('docentes')}
            className="px-2.5 py-1.5 bg-indigo-700 hover:bg-indigo-600 rounded-lg text-xs font-bold flex items-center gap-1"
          >
            <Users size={14} /> Docentes
          </button>
          <button
            onClick={() => setModal('salones')}
            className="px-2.5 py-1.5 bg-teal-700 hover:bg-teal-600 rounded-lg text-xs font-bold flex items-center gap-1"
          >
            <Building size={14} /> Salones
          </button>
          <button
            onClick={() => setModal('carreras')}
            className="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-xs font-bold flex items-center gap-1"
          >
            <GraduationCap size={14} /> Carreras
          </button>
          <button
            onClick={() => setModal('monitor')}
            className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 rounded-lg text-xs font-bold flex items-center gap-1"
          >
            <BarChart2 size={14} /> Horas y Reportes
          </button>
          <button
            onClick={() =>
              downloadFIIReport(tabsPeriodo, planEstudios, docentes, activePeriodo, {
                reportMeta,
              })
            }
            className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 rounded-lg text-xs font-bold flex items-center gap-1"
            title="Descargar Excel FII multi-hoja (Sin Asignar FII + General + Horas Docentes)"
          >
            <FileSpreadsheet size={14} /> Reporte FII
          </button>
          <button
            onClick={() => setModal('meta')}
            className="p-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg"
            title="Datos del encabezado PDF (UTP)"
          >
            <Settings size={15} />
          </button>
          <button
            onClick={() => setModal('reset')}
            className="px-2.5 py-1.5 bg-red-700 hover:bg-red-600 rounded-lg text-xs font-bold flex items-center gap-1"
            title={`Reiniciar materias y asignaciones de ${activePeriodo}`}
          >
            <RotateCcw size={14} /> Reiniciar Sem.
          </button>
        </div>
      </header>

      {/* Barra de pestañas de grupos */}
      <nav className="bg-white border-b border-slate-300 px-3 pt-2 flex items-center gap-1.5 overflow-x-auto">
        {tabsPeriodo.map((t) => {
          const active = safeStr(t.id) === safeStr(activeTabId);
          return (
            <div
              key={t.id}
              onClick={() => setActiveTabId(t.id)}
              className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg border border-b-0 cursor-pointer text-xs font-bold shrink-0 transition-colors ${
                active
                  ? t.tipo === 'service'
                    ? 'bg-purple-900 text-white border-purple-900'
                    : 'bg-[#F2BD1D] text-slate-900 border-[#D9A700]'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
              }`}
            >
              <span className="font-mono">{t.nombre}</span>
              <span className="text-[9px] opacity-75">
                {t.tipo === 'service' ? 'SRV' : 'FII'}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteGroup(t);
                }}
                className="opacity-60 hover:opacity-100 hover:text-red-500 ml-0.5"
                title="Eliminar grupo"
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        <button
          onClick={handleOpenNewGroup}
          className="px-2.5 py-1.5 mb-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-xs font-bold flex items-center gap-1 shrink-0"
        >
          <Plus size={14} /> Nuevo grupo
        </button>
      </nav>

      {/* Workspace principal */}
      {!activeTab ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center max-w-md space-y-4">
            <h2 className="text-lg font-bold text-slate-800">
              No hay grupos en {activePeriodo}
            </h2>
            <p className="text-sm text-slate-500">
              Crea el primer grupo de este periodo o carga tu catálogo de materias, docentes y salones desde Excel.
            </p>
            <button
              onClick={handleOpenNewGroup}
              className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-bold text-sm hover:bg-blue-700 inline-flex items-center gap-2"
            >
              <Plus size={16} /> Crear grupo en {activePeriodo}
            </button>
          </div>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Sidebar de materias arrastrables */}
            <aside className="w-72 bg-white border-r border-slate-300 flex flex-col shrink-0">
              <div className="p-3 border-b border-slate-200 space-y-2 bg-slate-50">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-700 uppercase">
                    Materias disponibles
                  </span>
                  <label className="text-[10px] font-semibold text-slate-600 flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAllPlan}
                      onChange={(e) => setShowAllPlan(e.target.checked)}
                    />
                    Ver todo
                  </label>
                </div>
                <div className="relative">
                  <Search size={13} className="absolute left-2 top-2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar código o materia..."
                    className="w-full pl-7 pr-2 py-1 border border-slate-300 rounded text-xs bg-white outline-none"
                    value={sidebarSearch}
                    onChange={(e) => setSidebarSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2.5">
                {sidebarMaterias.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Sin materias para este filtro. Marca "Ver todo", sube un Excel en Materias o agrega una abajo.
                  </p>
                ) : (
                  sidebarMaterias.map((m) => (
                    <DraggableMateria
                      key={getMateriaKey(m)}
                      materia={m}
                      horasAsignadas={horasAsignadasEnTab[normalizeCode(m.codigo)] || 0}
                    />
                  ))
                )}
              </div>

              {/* Alta rápida de materia personalizada al grupo */}
              <form
                onSubmit={handleAddCustomMateria}
                className="p-2.5 border-t border-slate-200 bg-slate-50 space-y-1.5"
              >
                <p className="text-[10px] font-bold text-slate-600 uppercase">
                  Materia rápida para {activeTab.nombre}
                </p>
                <div className="flex gap-1">
                  <input
                    placeholder="Cód."
                    className="w-16 px-1.5 py-1 border border-slate-300 rounded text-[11px] font-mono uppercase bg-white"
                    value={customMat.codigo}
                    onChange={(e) => setCustomMat({ ...customMat, codigo: e.target.value })}
                  />
                  <input
                    placeholder="Nombre"
                    className="flex-1 px-1.5 py-1 border border-slate-300 rounded text-[11px] uppercase bg-white"
                    value={customMat.nombre}
                    onChange={(e) => setCustomMat({ ...customMat, nombre: e.target.value })}
                  />
                </div>
                <div className="flex gap-1.5 items-center text-[10px]">
                  <label className="flex items-center gap-0.5">
                    T:
                    <input
                      type="number"
                      min="0"
                      className="w-10 px-1 py-0.5 border border-slate-300 rounded bg-white"
                      value={customMat.horasT}
                      onChange={(e) => setCustomMat({ ...customMat, horasT: e.target.value })}
                    />
                  </label>
                  <label className="flex items-center gap-0.5">
                    L:
                    <input
                      type="number"
                      min="0"
                      className="w-10 px-1 py-0.5 border border-slate-300 rounded bg-white"
                      value={customMat.horasL}
                      onChange={(e) => setCustomMat({ ...customMat, horasL: e.target.value })}
                    />
                  </label>
                  <label className="flex items-center gap-0.5 ml-auto cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customMat.esFII}
                      onChange={(e) => setCustomMat({ ...customMat, esFII: e.target.checked })}
                    />
                    FII
                  </label>
                  <button
                    type="submit"
                    className="px-2 py-1 bg-slate-800 text-white rounded font-bold hover:bg-slate-700"
                  >
                    +
                  </button>
                </div>
              </form>
            </aside>

            {/* Panel derecho: cuadrícula de horario */}
            <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
              {/* Sub-barra del grupo activo */}
              <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap gap-2 items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded font-mono font-bold text-xs ${
                      activeTab.tipo === 'service'
                        ? 'bg-purple-100 text-purple-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {activeTab.nombre}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    {activeTab.config?.carrera || 'Sin carrera'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {activeTab.config?.anio}° Año · {activeTab.config?.turno || ''}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 items-center">
                  <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1 mr-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showDomingo}
                      onChange={(e) => setShowDomingo(e.target.checked)}
                    />
                    Domingo
                  </label>
                  <button
                    onClick={handleOpenEditGroup}
                    className="px-2.5 py-1 bg-slate-100 border border-slate-300 rounded text-xs font-semibold hover:bg-slate-200 flex items-center gap-1"
                  >
                    <Edit size={13} /> Editar
                  </button>
                  <button
                    onClick={handleDuplicateGroup}
                    className="px-2.5 py-1 bg-slate-100 border border-slate-300 rounded text-xs font-semibold hover:bg-slate-200 flex items-center gap-1"
                  >
                    <Copy size={13} /> Duplicar
                  </button>
                  <button
                    onClick={() =>
                      downloadGroupSchedule(activeTab, 'pdf', {
                        reportMeta,
                        periodo: activePeriodo,
                        allTabs: tabsPeriodo,
                      })
                    }
                    className="px-2.5 py-1 bg-blue-700 text-white rounded text-xs font-bold hover:bg-blue-800 flex items-center gap-1"
                  >
                    <FileText size={13} /> PDF UTP
                  </button>
                  <button
                    onClick={() =>
                      downloadGroupSchedule(activeTab, 'excel', {
                        reportMeta,
                        periodo: activePeriodo,
                        allTabs: tabsPeriodo,
                      })
                    }
                    className="px-2.5 py-1 bg-emerald-700 text-white rounded text-xs font-bold hover:bg-emerald-800 flex items-center gap-1"
                  >
                    <FileSpreadsheet size={13} /> Excel
                  </button>
                </div>
              </div>

              {/* Grilla de horarios */}
              <div className="flex-1 overflow-auto p-2">
                <div
                  className="grid bg-slate-200 border border-slate-300 min-w-[960px]"
                  style={{
                    gridTemplateColumns: `92px repeat(${diasVisibles.length}, minmax(135px, 1fr))`,
                  }}
                >
                  {/* Cabecera */}
                  <div className="bg-slate-800 text-white text-[11px] font-bold p-2 text-center sticky top-0 z-30">
                    Hora
                  </div>
                  {diasVisibles.map((d) => (
                    <div
                      key={d}
                      className="bg-slate-800 text-white text-xs font-bold p-2 text-center sticky top-0 z-30 border-l border-slate-700"
                    >
                      {d}
                    </div>
                  ))}

                  {/* Filas por bloque horario */}
                  {bloquesHorarios.map((b) => (
                    <React.Fragment key={b.id}>
                      <div className="bg-slate-50 border-t border-slate-300 px-1.5 py-2 flex flex-col justify-center items-center text-[10px] font-bold text-slate-700 text-center">
                        <span>{b.inicio}</span>
                        <span className="text-slate-400 font-normal">a</span>
                        <span>{b.fin}</span>
                      </div>
                      {diasVisibles.map((d) => {
                        const cellId = `${d}-${b.id}`;
                        const asig = activeTab.horario?.[cellId] || null;

                        let conflictos = {};
                        let isOverloaded = false;
                        let statusValidacion = 'ok';
                        let esVirtual = false;
                        let esFusion = false;
                        let gruposFusionados = [];
                        let posiblesDocentes = [];

                        if (asig?.materia) {
                          const codMat = normalizeCode(asig.materia.codigo);
                          const totalPlan =
                            (Number(asig.materia.horasT) || 0) +
                            (Number(asig.materia.horasL) || 0);
                          if (totalPlan > 0 && (horasAsignadasEnTab[codMat] || 0) > totalPlan) {
                            statusValidacion = 'excedido';
                          }

                          esVirtual = checkEsVirtual(asig.salon);
                          const others = (slotOccupancy.get(cellId) || []).filter(
                            (o) => o.tabId !== safeStr(activeTab.id)
                          );

                          if (asig.docente?.id) {
                            const docId = safeStr(asig.docente.id);
                            const docStats = teacherStatsMap.get(docId);
                            if (
                              docStats &&
                              docStats.horasRequeridas > 0 &&
                              docStats.totalGeneral > docStats.horasRequeridas
                            ) {
                              isOverloaded = true;
                            }

                            const docHits = others.filter((o) => o.docenteId === docId);
                            if (docHits.length > 0) {
                              const sameCode = docHits.every((h) => h.codigo === codMat);
                              if (sameCode) {
                                esFusion = true;
                                gruposFusionados = docHits.map((h) => h.tabNombre);
                              } else {
                                conflictos.docente = true;
                                conflictos.docenteDetalle = docHits
                                  .map((h) => h.tabNombre)
                                  .join(', ');
                              }
                            }
                          }

                          // Conflicto de salón: se ignora si es virtual o si es la misma fusión docente+materia
                          const salonClean = cleanText(asig.salon);
                          if (salonClean && !esVirtual) {
                            const salonHits = others.filter(
                              (o) => o.salon === salonClean && !o.esVirtual
                            );
                            const realConflicts = salonHits.filter(
                              (h) =>
                                !(
                                  asig.docente?.id &&
                                  h.docenteId === safeStr(asig.docente.id) &&
                                  h.codigo === codMat
                                )
                            );
                            if (realConflicts.length > 0) {
                              conflictos.salon = true;
                              conflictos.salonDetalle = realConflicts
                                .map((h) => h.tabNombre)
                                .join(', ');
                            }
                          }

                          posiblesDocentes = buildPosiblesDocentes(cellId, asig);
                        }

                        return (
                          <DroppableCell
                            key={cellId}
                            id={cellId}
                            asignacion={asig}
                            onRemove={handleRemoveCell}
                            onDocenteChange={handleDocenteChange}
                            onTipoChange={handleTipoChange}
                            onSalonChange={handleSalonChange}
                            posiblesDocentes={posiblesDocentes}
                            statusValidacion={statusValidacion}
                            conflictos={conflictos}
                            isOverloaded={isOverloaded}
                            esVirtual={esVirtual}
                            esFusion={esFusion}
                            gruposFusionados={gruposFusionados}
                          />
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </main>
          </div>

          <DragOverlay>
            {activeDragMateria ? (
              <div className="bg-blue-700 text-white px-3 py-2 rounded-lg shadow-xl text-xs font-bold border border-blue-900">
                <span className="font-mono mr-1.5">{activeDragMateria.codigo}</span>
                {activeDragMateria.nombre}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* Modales */}
      {(modal === 'config' || modal === 'edit_config') && (
        <ConfigPanel
          opciones={{ carreras: carrerasUnicas }}
          seleccion={configDraft}
          isEditing={modal === 'edit_config'}
          onChange={(k, v) => setConfigDraft((prev) => ({ ...prev, [k]: v }))}
          onConfirm={handleConfirmGroup}
          onCancel={() => setModal(null)}
        />
      )}

      {modal === 'carreras' && (
        <CarrerasManager
          carreras={carreras}
          planEstudios={planEstudios}
          onUpdateCarreras={setCarreras}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'salones' && (
        <SalonesManager
          salones={salones}
          onUpdateSalones={setSalones}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'materias' && (
        <MateriasManager
          planEstudios={planEstudios}
          carreras={carrerasUnicas}
          onUpdatePlan={setPlanEstudios}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'docentes' && (
        <DocentesManager
          docentes={docentes}
          planEstudios={planEstudios}
          tabsPeriodo={tabsPeriodo}
          activePeriodo={activePeriodo}
          onUpdateDocentes={setDocentes}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'monitor' && (
        <TeacherMonitor
          docentes={docentes}
          tabsPeriodo={tabsPeriodo}
          planEstudios={planEstudios}
          activePeriodo={activePeriodo}
          reportMeta={reportMeta}
          onUpdateDocenteTope={handleUpdateDocenteTope}
          onClose={() => setModal(null)}
        />
      )}

      {/* Modal Reiniciar Semestre */}
      {modal === 'reset' && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-red-700 text-white p-4 flex justify-between items-center">
              <h2 className="font-bold text-base flex items-center gap-2">
                <RotateCcw size={18} /> Reiniciar Semestre: {activePeriodo}
              </h2>
              <button onClick={() => setModal(null)} className="hover:bg-white/20 p-1 rounded-full">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <p className="text-slate-600 text-xs">
                Afecta <strong>únicamente</strong> a los {tabsPeriodo.length} grupo(s) de{' '}
                <strong>{activePeriodo}</strong>. Los demás semestres quedan intactos.
              </p>

              <div className="space-y-2">
                <label className="flex items-start gap-2 p-2.5 border rounded-lg cursor-pointer hover:bg-slate-50">
                  <input
                    type="radio"
                    name="resetMode"
                    checked={resetMode === 'unassign_teachers'}
                    onChange={() => setResetMode('unassign_teachers')}
                    className="mt-1"
                  />
                  <div>
                    <p className="font-bold text-slate-800 text-xs">
                      Quitar solo docentes asignados
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Conserva las materias y salones colocados en cada bloque.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 border rounded-lg cursor-pointer hover:bg-slate-50">
                  <input
                    type="radio"
                    name="resetMode"
                    checked={resetMode === 'clear_grids'}
                    onChange={() => setResetMode('clear_grids')}
                    className="mt-1"
                  />
                  <div>
                    <p className="font-bold text-slate-800 text-xs">
                      Vaciar horarios (conservar pestañas de grupos)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Deja los grupos creados pero sus cuadrículas en blanco.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 border border-red-200 bg-red-50/40 rounded-lg cursor-pointer hover:bg-red-50">
                  <input
                    type="radio"
                    name="resetMode"
                    checked={resetMode === 'delete_tabs'}
                    onChange={() => setResetMode('delete_tabs')}
                    className="mt-1"
                  />
                  <div>
                    <p className="font-bold text-red-800 text-xs">
                      Eliminar todos los grupos y horarios del semestre
                    </p>
                    <p className="text-[11px] text-red-600">
                      Borra todas las pestañas de {activePeriodo}. No borra el catálogo general.
                    </p>
                  </div>
                </label>
              </div>

              <label className="flex items-center gap-2 pt-2 border-t border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetClearPrefs}
                  onChange={(e) => setResetClearPrefs(e.target.checked)}
                />
                Limpiar también las materias preferidas de docentes para {activePeriodo}
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setModal(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleExecuteResetSemester}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-red-700 text-white hover:bg-red-800 flex items-center gap-1"
                >
                  <Trash2 size={13} /> Ejecutar reinicio
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Datos de Encabezado UTP */}
      {modal === 'meta' && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-slate-800 text-white p-4 flex justify-between items-center">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Settings size={18} /> Encabezado Oficial de Reportes PDF
              </h2>
              <button onClick={() => setModal(null)} className="hover:bg-white/20 p-1 rounded-full">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {[
                ['sede', 'Sede'],
                ['centroRegional', 'Centro Regional'],
                ['facultad', 'Facultad'],
                ['programa', 'Programa (ej. Pregrado)'],
                ['anioCalendario', 'Año calendario (ej. 2027)'],
                ['validoDesde', 'Válido desde (ej. 11/01/2027)'],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="font-bold text-slate-600 block mb-1">{label}</label>
                  <input
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded outline-none focus:ring-2 focus:ring-blue-500"
                    value={reportMeta?.[key] || ''}
                    onChange={(e) =>
                      setReportMeta((prev) => ({ ...(prev || DEFAULT_REPORT_META), [key]: e.target.value }))
                    }
                  />
                </div>
              ))}
              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setModal(null)}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 flex items-center gap-1"
                >
                  <CheckCircle size={14} /> Listo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <OrganizadorApp />
    </ErrorBoundary>
  );
}