export const dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const diasReporte = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export const diasAbrevHorario = {
  Lunes: 'L',
  Martes: 'MA',
  Miércoles: 'MI',
  Jueves: 'J',
  Viernes: 'V',
  Sábado: 'S',
  Domingo: 'D',
};

export const diasColDocente = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export const bloquesHorarios = [
  { id: '1', inicio: '7:00 AM', fin: '7:45 AM', corto: '7:00-7:45' },
  { id: '2', inicio: '7:50 AM', fin: '8:35 AM', corto: '7:50-8:35' },
  { id: '3', inicio: '8:40 AM', fin: '9:25 AM', corto: '8:40-9:25' },
  { id: '4', inicio: '9:30 AM', fin: '10:15 AM', corto: '9:30-10:15' },
  { id: '5', inicio: '10:20 AM', fin: '11:05 AM', corto: '10:20-11:05' },
  { id: '6', inicio: '11:10 AM', fin: '11:55 AM', corto: '11:10-11:55' },
  { id: '7', inicio: '12:00 PM', fin: '12:45 PM', corto: '12:00-12:45' },
  { id: '8', inicio: '12:50 PM', fin: '1:35 PM', corto: '12:50-1:35' },
  { id: '9', inicio: '1:40 PM', fin: '2:25 PM', corto: '1:40-2:25' },
  { id: '10', inicio: '2:30 PM', fin: '3:15 PM', corto: '2:30-3:15' },
  { id: '11', inicio: '3:20 PM', fin: '4:05 PM', corto: '3:20-4:05' },
  { id: '12', inicio: '4:10 PM', fin: '4:55 PM', corto: '4:10-4:55' },
  { id: '13', inicio: '5:00 PM', fin: '5:45 PM', corto: '5:00-5:45' },
  { id: '14', inicio: '5:50 PM', fin: '6:35 PM', corto: '5:50-6:35' },
  { id: '15', inicio: '6:40 PM', fin: '7:25 PM', corto: '6:40-7:25' },
  { id: '16', inicio: '7:30 PM', fin: '8:15 PM', corto: '7:30-8:15' },
  { id: '17', inicio: '8:20 PM', fin: '9:05 PM', corto: '8:20-9:05' },
  { id: '18', inicio: '9:10 PM', fin: '9:55 PM', corto: '9:10-9:55' },
  { id: '19', inicio: '10:00 PM', fin: '10:45 PM', corto: '10:00-10:45' },
];

export const PERIODOS = ['1er Semestre', '2do Semestre', 'Verano'];

export const DEFAULT_REPORT_META = {
  sede: 'PANAMÁ OESTE',
  centroRegional: 'CR PANAMA OESTE',
  facultad: 'INGENIERÍA INDUSTRIAL',
  programa: 'Pregrado',
  anioCalendario: String(new Date().getFullYear() + 1),
  validoDesde: '',
};

export const safeStr = (val) => (val === null || val === undefined ? '' : String(val));

export const cleanText = (txt) =>
  safeStr(txt)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const cleanCode = (code) =>
  safeStr(code).trim().toUpperCase().replace(/\s+/g, '');

export const normalizeCode = (code) => {
  const s = cleanCode(code);
  if (!s) return '';
  if (/^\d{1,3}$/.test(s)) return s.padStart(4, '0');
  return s;
};

export const getMateriaKey = (m) =>
  [
    normalizeCode(m?.codigo),
    cleanText(m?.carrera),
    cleanText(m?.anio),
    cleanText(m?.semestre),
  ].join('||');

export const makeDocenteId = (nombre) => {
  const base = cleanText(nombre)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `doc_${base || Date.now()}`;
};

export const makeSalonId = (nombre) => {
  const base = cleanText(nombre)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `sal_${base || Date.now()}`;
};

export const isVirtualSalonName = (text) => {
  const t = cleanText(text);
  if (!t) return false;
  return (
    t.includes('virtual') ||
    t.includes('remoto') ||
    t.includes('remota') ||
    t.includes('online') ||
    t.includes('en linea') ||
    t.includes('teams') ||
    t.includes('zoom') ||
    t.includes('asincron')
  );
};

export const normalizePeriodo = (val, fallback = '1er Semestre') => {
  const t = cleanText(val);
  if (!t) return fallback;
  if (t.includes('verano') || t === 'v' || t === '3') return 'Verano';
  if (t.includes('2') || t.includes('ii') || t.includes('segundo')) return '2do Semestre';
  if (t.includes('1') || t.includes('i') || t.includes('primer')) return '1er Semestre';
  return fallback;
};

export const getPeriodoAbrev = (periodo) => {
  if (periodo === 'Verano') return 'V';
  if (periodo === '2do Semestre') return 'II';
  return 'I';
};

export const getPeriodoLabel = (periodo, anioCalendario = '') => {
  const base = periodo === 'Verano' ? 'Verano' : periodo || '1er Semestre';
  return anioCalendario ? `${base} ${anioCalendario}` : base;
};

export const formatFechaDDMMYYYY = (date = new Date()) => {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
};

export const formatFechaHora = (date = new Date()) => {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${formatFechaDDMMYYYY(date)} ${hh}:${mm}`;
};

export const parseCellId = (cellId) => {
  const raw = safeStr(cellId);
  const idx = raw.lastIndexOf('-');
  if (idx === -1) return { dia: raw, bloqueId: '', diaIndex: -1, bloqueIndex: -1 };
  const dia = raw.slice(0, idx);
  const bloqueId = raw.slice(idx + 1);
  return {
    dia,
    bloqueId,
    diaIndex: diasReporte.indexOf(dia),
    bloqueIndex: bloquesHorarios.findIndex((b) => b.id === bloqueId),
  };
};

export const getDocentePreferredMaterias = (docente, periodo) => {
  if (!docente) return [];
  const porSem = docente.preferenciasPorSemestre?.[periodo];
  if (Array.isArray(porSem) && porSem.length > 0) return porSem;
  return Array.isArray(docente.materias) ? docente.materias : [];
};