import * as XLSX from 'xlsx';
import {
  cleanText,
  normalizeCode,
  normalizePeriodo,
  makeDocenteId,
  makeSalonId,
  isVirtualSalonName,
  getMateriaKey,
  safeStr,
} from './constants';

const readSheetRows = async (file) => {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const ws = wb.Sheets[sheetName];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
};

const normalizeHeaderCell = (val) =>
  cleanText(val).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

const findHeaderRowIndex = (rows, keywords, maxScan = 25) => {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, maxScan);

  for (let i = 0; i < limit; i++) {
    const row = Array.isArray(rows[i]) ? rows[i] : [];
    const normalized = row.map(normalizeHeaderCell);
    let score = 0;
    keywords.forEach((kw) => {
      if (normalized.some((cell) => cell === kw || cell.includes(kw))) score++;
    });
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore > 0 ? bestIdx : 0;
};

const mapRowByHeaders = (headers, row) => {
  const obj = {};
  headers.forEach((h, idx) => {
    if (h) obj[h] = row[idx] !== undefined && row[idx] !== null ? row[idx] : '';
  });
  return obj;
};

const getVal = (rowObj, candidates) => {
  const keys = Object.keys(rowObj);
  for (const cand of candidates) {
    const exact = keys.find((k) => k === cand);
    if (exact && safeStr(rowObj[exact]).trim() !== '') return safeStr(rowObj[exact]).trim();
  }
  for (const cand of candidates) {
    const partial = keys.find((k) => k.includes(cand));
    if (partial && safeStr(rowObj[partial]).trim() !== '') return safeStr(rowObj[partial]).trim();
  }
  return '';
};

const parseBoolFII = (val, defaultVal = true) => {
  const t = cleanText(val);
  if (!t) return defaultVal;
  if (['no', 'false', '0', 'externa', 'externo', 'servicio', 'otra'].includes(t)) return false;
  if (['si', 'true', '1', 'fii', 'industrial'].includes(t)) return true;
  return defaultVal;
};

// ─────────────────────────────────────────────
// 1. IMPORTAR MATERIAS (PLAN / SEMESTRE)
// ─────────────────────────────────────────────
export const parseMateriasExcel = async (file, defaultOptions = {}) => {
  const rows = await readSheetRows(file);
  if (!rows.length) return [];

  const headerIdx = findHeaderRowIndex(rows, [
    'asignatura',
    'materia',
    'cod asig',
    'codigo',
    'carrera',
    'clases',
    'lab',
  ]);
  const headers = (rows[headerIdx] || []).map(normalizeHeaderCell);
  const dataRows = rows.slice(headerIdx + 1);
  const materias = [];

  dataRows.forEach((r) => {
    const rowObj = mapRowByHeaders(headers, r);
    const rawCodigo = getVal(rowObj, ['cod asig', 'codigo', 'asig', 'cod']);
    const nombre = getVal(rowObj, ['asignatura', 'nombre asignatura', 'materia', 'nombre', 'descripcion']);
    if (!rawCodigo && !nombre) return;

    const codigo = normalizeCode(rawCodigo) || `SC${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const carrera = getVal(rowObj, ['carrera', 'licenciatura', 'programa']) || defaultOptions.carrera || 'General';
    const rawAnio = getVal(rowObj, ['ano', 'anio', 'year', 'nivel', 'a o']);
    let sem = getVal(rowObj, ['semestre', 'sem', 'periodo']);

    if (sem) {
      const semClean = cleanText(sem);
      if (semClean.includes('verano') || semClean === 'v') sem = 'VERANO';
      else if (semClean === '0' || semClean.includes('anual')) sem = '0';
      else if (semClean.includes('2') || semClean === 'ii') sem = '2';
      else if (semClean.includes('1') || semClean === 'i') sem = '1';
      else sem = sem.toUpperCase();
    } else if (defaultOptions.semestreDefault !== undefined) {
      sem = defaultOptions.semestreDefault;
    }

    const horasT = parseInt(getVal(rowObj, ['clases', 'horas t', 'ht', 'teoria', 'teo', 't']), 10) || 0;
    const horasL = parseInt(getVal(rowObj, ['lab', 'horas l', 'hl', 'practica', 'laboratorio', 'l']), 10) || 0;
    const codHora = getVal(rowObj, ['c hora', 'cod hora', 'codigo hora', 'chora']);
    const rawFII = getVal(rowObj, ['fii', 'es fii', 'esfii', 'facultad industrial', 'tipo']);
    const esFII = parseBoolFII(rawFII, true);

    materias.push({
      codigo,
      nombre: nombre || 'SIN NOMBRE',
      carrera,
      anio: rawAnio || '1',
      semestre: sem,
      horasT,
      horasL,
      codHora,
      esFII,
    });
  });

  return materias;
};

export const mergeMaterias = (existing = [], imported = [], mode = 'merge') => {
  if (mode === 'replace') return imported;
  const map = new Map();
  existing.forEach((m) => map.set(getMateriaKey(m), m));
  imported.forEach((m) => {
    const key = getMateriaKey(m);
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, ...m, codHora: m.codHora || prev.codHora || '' } : m);
  });
  return Array.from(map.values());
};

// ─────────────────────────────────────────────
// 2. IMPORTAR DOCENTES Y PREFERENCIAS POR SEMESTRE
// ─────────────────────────────────────────────
export const parseDocentesPreferenciasExcel = async (
  file,
  planEstudios = [],
  periodoDefault = '1er Semestre'
) => {
  const rows = await readSheetRows(file);
  if (!rows.length) return [];

  const headerIdx = findHeaderRowIndex(rows, [
    'nombre',
    'profesor',
    'docente',
    'cedula',
    'cod asig',
    'asignatura',
    'clasificacion',
  ]);
  const headers = (rows[headerIdx] || []).map(normalizeHeaderCell);
  const dataRows = rows.slice(headerIdx + 1);

  const materiasByCode = {};
  (planEstudios || []).forEach((m) => {
    const c = normalizeCode(m?.codigo);
    if (c && !materiasByCode[c]) materiasByCode[c] = m;
  });

  // Agrupamos por NOMBRE normalizado (NO por cédula, ya que Docente.xlsx la incrementa por fila)
  const docentesMap = new Map();

  dataRows.forEach((r) => {
    const rowObj = mapRowByHeaders(headers, r);
    const nombreDocente = getVal(rowObj, ['nombre docente', 'nombre', 'profesor', 'docente', 'empleado']);
    if (!nombreDocente) return;

    const id = makeDocenteId(nombreDocente);
    const cedula = getVal(rowObj, ['cedula', 'id', 'identificacion']);
    const seguroSocial = getVal(rowObj, ['s social', 'seguro social', 'ss', 'seguro']);
    const dedicacion = getVal(rowObj, ['dedicacion', 'jornada']);
    const clasificacion = getVal(rowObj, ['clasificacion', 'categoria', 'tipo']);
    const posicion = getVal(rowObj, ['no posicion', 'posicion', 'nro posicion']);
    const rawTope = getVal(rowObj, ['horas requeridas', 'horas tope', 'requeridas', 'tope', 'carga requerida', 'meta']);
    const horasTope = rawTope !== '' ? parseInt(rawTope, 10) || 0 : undefined;
    const observacion = getVal(rowObj, ['observacion', 'observaciones', 'notas']);
    const rawPeriodo = getVal(rowObj, ['semestre', 'periodo', 'ciclo']);
    const rowPeriodo = rawPeriodo ? normalizePeriodo(rawPeriodo, periodoDefault) : periodoDefault;

    if (!docentesMap.has(id)) {
      docentesMap.set(id, {
        id,
        nombre: nombreDocente,
        cedula: cedula || '',
        seguroSocial: seguroSocial || '',
        dedicacion: dedicacion || '',
        clasificacion: clasificacion || '',
        posicion: posicion || '',
        horasTope,
        horasExtraord: 0,
        horasAdHonoren: 0,
        horasAdicionales: 0,
        cargoAdmin: '',
        codigoAdmin: '',
        horasAdmin: 0,
        observacion: observacion || '',
        materias: [],
        preferenciasPorSemestre: {},
      });
    } else {
      const existing = docentesMap.get(id);
      if (!existing.cedula && cedula) existing.cedula = cedula;
      if (!existing.seguroSocial && seguroSocial) existing.seguroSocial = seguroSocial;
      if (!existing.dedicacion && dedicacion) existing.dedicacion = dedicacion;
      if (!existing.clasificacion && clasificacion) existing.clasificacion = clasificacion;
      if (!existing.posicion && posicion) existing.posicion = posicion;
      if (existing.horasTope === undefined && horasTope !== undefined) existing.horasTope = horasTope;
      if (!existing.observacion && observacion) existing.observacion = observacion;
    }

    const docObj = docentesMap.get(id);
    const rawCodAsig = getVal(rowObj, ['cod asig', 'codigo asignatura', 'codigo', 'cod', 'asig']);
    const codAsig = normalizeCode(rawCodAsig);
    let nombreAsig = getVal(rowObj, ['nombre asignatura', 'asignatura', 'materia', 'descripcion']);

    if (!nombreAsig && codAsig && materiasByCode[codAsig]) {
      nombreAsig = materiasByCode[codAsig].nombre;
    }

    if (codAsig || nombreAsig) {
      const refMat = codAsig ? materiasByCode[codAsig] : null;
      const matItem = {
        codigo: codAsig || '',
        nombre: nombreAsig || 'Materia sin nombre',
        horasT: refMat?.horasT || 0,
        horasL: refMat?.horasL || 0,
      };

      const matchFn = (m) =>
        (matItem.codigo && normalizeCode(m.codigo) === matItem.codigo) ||
        (!matItem.codigo && cleanText(m.nombre) === cleanText(matItem.nombre));

      if (!docObj.materias.some(matchFn)) {
        docObj.materias.push(matItem);
      }

      if (!docObj.preferenciasPorSemestre[rowPeriodo]) {
        docObj.preferenciasPorSemestre[rowPeriodo] = [];
      }
      if (!docObj.preferenciasPorSemestre[rowPeriodo].some(matchFn)) {
        docObj.preferenciasPorSemestre[rowPeriodo].push(matItem);
      }
    }
  });

  return Array.from(docentesMap.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
};

export const mergeDocentesPreferencias = (
  existing = [],
  imported = [],
  periodo = '1er Semestre',
  mode = 'replace_semester'
) => {
  const byKey = new Map();

  (existing || []).forEach((d) => {
    const k = cleanText(d.nombre) || d.id;
    byKey.set(k, d);
  });

  (imported || []).forEach((imp) => {
    const k = cleanText(imp.nombre) || imp.id;
    const prev = byKey.get(k);

    if (!prev) {
      byKey.set(k, {
        ...imp,
        horasTope: imp.horasTope !== undefined ? imp.horasTope : 0,
      });
      return;
    }

    const prevPrefs = { ...(prev.preferenciasPorSemestre || {}) };
    const impPrefs = imp.preferenciasPorSemestre || {};

    Object.entries(impPrefs).forEach(([per, mats]) => {
      if (mode === 'replace_semester' || per === periodo) {
        prevPrefs[per] = mats;
      } else {
        const merged = [...(prevPrefs[per] || [])];
        mats.forEach((m) => {
          const exists = merged.some(
            (em) =>
              (m.codigo && normalizeCode(em.codigo) === normalizeCode(m.codigo)) ||
              cleanText(em.nombre) === cleanText(m.nombre)
          );
          if (!exists) merged.push(m);
        });
        prevPrefs[per] = merged;
      }
    });

    const mergedGlobal = [...(prev.materias || [])];
    (imp.materias || []).forEach((m) => {
      const exists = mergedGlobal.some(
        (em) =>
          (m.codigo && normalizeCode(em.codigo) === normalizeCode(m.codigo)) ||
          cleanText(em.nombre) === cleanText(m.nombre)
      );
      if (!exists) mergedGlobal.push(m);
    });

    byKey.set(k, {
      ...prev,
      cedula: imp.cedula || prev.cedula || '',
      seguroSocial: imp.seguroSocial || prev.seguroSocial || '',
      dedicacion: imp.dedicacion || prev.dedicacion || '',
      clasificacion: imp.clasificacion || prev.clasificacion || '',
      posicion: imp.posicion || prev.posicion || '',
      horasTope: imp.horasTope !== undefined ? imp.horasTope : prev.horasTope || 0,
      observacion: imp.observacion || prev.observacion || '',
      materias: mergedGlobal,
      preferenciasPorSemestre: prevPrefs,
    });
  });

  return Array.from(byKey.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
};

// ─────────────────────────────────────────────
// 3. IMPORTAR SALONES (PRESENCIALES Y VIRTUALES)
// ─────────────────────────────────────────────
export const parseSalonesExcel = async (file) => {
  const rows = await readSheetRows(file);
  if (!rows.length) return [];

  const headerIdx = findHeaderRowIndex(rows, ['salon', 'aula', 'codigo', 'tipo', 'modalidad', 'edificio', 'capacidad']);
  const headers = (rows[headerIdx] || []).map(normalizeHeaderCell);
  const dataRows = rows.slice(headerIdx + 1);
  const salones = [];

  dataRows.forEach((r) => {
    const rowObj = mapRowByHeaders(headers, r);
    const nombre = getVal(rowObj, ['salon', 'aula', 'nombre salon', 'nombre', 'codigo']);
    if (!nombre) return;

    const tipoRaw = getVal(rowObj, ['tipo', 'modalidad', 'es virtual', 'virtual']);
    const edificio = getVal(rowObj, ['edificio', 'pabellon', 'ubicacion', 'sede']);
    const capacidad = parseInt(getVal(rowObj, ['capacidad', 'cupo', 'puestos']), 10) || 0;
    const notas = getVal(rowObj, ['notas', 'observacion', 'descripcion']);

    const tipoClean = cleanText(tipoRaw);
    const esVirtual =
      ['si', 'true', '1', 'v'].includes(tipoClean) ||
      isVirtualSalonName(tipoRaw) ||
      isVirtualSalonName(nombre) ||
      isVirtualSalonName(notas);

    salones.push({
      id: makeSalonId(nombre),
      nombre: nombre.toUpperCase(),
      edificio: edificio || (esVirtual ? 'Plataforma Virtual' : ''),
      capacidad,
      esVirtual,
      notas,
    });
  });

  return salones;
};

export const mergeSalones = (existing = [], imported = [], mode = 'merge') => {
  if (mode === 'replace') return imported;
  const map = new Map();
  (existing || []).forEach((s) => map.set(cleanText(s.nombre), s));
  (imported || []).forEach((s) => map.set(cleanText(s.nombre), s));
  return Array.from(map.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
};

// ─────────────────────────────────────────────
// 4. PLANTILLAS EXCEL DESCARGABLES
// ─────────────────────────────────────────────
export const downloadTemplateMaterias = () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Carrera', 'Año', 'Semestre', 'Cod. Asig.', 'Asignatura', 'Clases', 'Lab.', 'C. Hora', 'FII'],
    ['Licenciatura en Ingeniería Industrial', 1, 0, '7987', 'CÁLCULO I', 5, 0, '', 'SI'],
    ['Licenciatura en Ingeniería Industrial', 4, 1, '3057', 'ESTUDIO DE TRABAJO', 4, 2, '0657', 'SI'],
    ['Licenciatura en Ingeniería Industrial', 4, 'VERANO', '1180', 'INTRODUCCIÓN A LA VIDA LABORAL', 1, 0, '', 'SI'],
    ['Licenciatura en Redes Informáticas', 1, 'VERANO', '1429', 'CONTABILIDAD GENERAL', 3, 2, '0629', 'NO'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Materias');
  XLSX.writeFile(wb, 'Plantilla_Materias_Semestre.xlsx');
};

export const downloadTemplateDocentes = (periodo = '1er Semestre') => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['CEDULA', 'NOMBRE', 'S. SOCIAL', 'DEDICACION', 'CLASIFICACION', 'No. POSICION', 'HORAS REQUERIDAS', 'PERIODO', 'COD ASIG', 'NOMBRE ASIGNATURA'],
    ['08-0844-000573', 'ATENCIO, YAHANY', '8-0844-00573', 'Tiempo Parcial', 'INSTRUCTOR A-1 CON ESTABILIDAD', '1950', 12, periodo, '1180', 'INTRODUCCIÓN A LA VIDA LABORAL'],
    ['08-0223-002146', 'GONZALEZ, GASPAR', '', 'Tiempo Completo', 'PROFESOR ESPECIAL IV', '', 16, periodo, '0771', 'TRANSPORTE MULTIMODAL DE CARGA II'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Preferencias');
  XLSX.writeFile(wb, `Plantilla_Preferencias_Docentes_${periodo.replace(/\s+/g, '_')}.xlsx`);
};

export const downloadTemplateSalones = () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Salon', 'Tipo', 'Edificio', 'Capacidad', 'Notas'],
    ['9B-1', 'Presencial', 'Edificio 9', 40, ''],
    ['9D-6', 'Presencial', 'Edificio 9', 35, ''],
    ['LAB-FII-1', 'Presencial', 'Laboratorio Industrial', 25, 'Computadoras'],
    ['VIRTUAL', 'Virtual', 'Microsoft Teams', 100, 'Sin restricción de choque físico'],
    ['VIRTUAL-2', 'Virtual', 'Zoom / Teams', 100, ''],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Salones');
  XLSX.writeFile(wb, 'Plantilla_Salones.xlsx');
};