import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  diasReporte,
  diasAbrevHorario,
  diasColDocente,
  bloquesHorarios,
  DEFAULT_REPORT_META,
  cleanCode,
  cleanText,
  normalizeCode,
  safeStr,
  getPeriodoAbrev,
  getPeriodoLabel,
  formatFechaDDMMYYYY,
  formatFechaHora,
  parseCellId,
} from './constants';

const resolveEsFII = (asignacion, tab, planEstudios) => {
  if (!asignacion?.materia) return false;
  if (tab?.tipo === 'service') return false;
  const cod = normalizeCode(asignacion.materia.codigo);
  const car = cleanText(tab?.config?.carrera);
  const lista = Array.isArray(planEstudios) ? planEstudios : [];

  const exactMatch = lista.find(
    (m) => normalizeCode(m?.codigo) === cod && (!car || cleanText(m?.carrera) === car)
  );
  const fallbackMatch = exactMatch || lista.find((m) => normalizeCode(m?.codigo) === cod);

  if (fallbackMatch) return fallbackMatch.esFII !== false;
  return asignacion.materia.esFII !== false;
};

// ─────────────────────────────────────────────
// CÁLCULO UNIFICADO DE CARGA DOCENTE (FUSIÓN = 1 HORA)
// ─────────────────────────────────────────────
export const computeTeacherLoad = (docente, tabs = []) => {
  const safeTabs = Array.isArray(tabs) ? tabs : [];
  const docId = safeStr(docente?.id);
  const entriesByKey = new Map();

  safeTabs.forEach((tab) => {
    const horario = tab?.horario || {};
    Object.entries(horario).forEach(([cellId, asignacion]) => {
      if (!asignacion?.materia) return;
      if (safeStr(asignacion?.docente?.id) !== docId) return;

      const cod = normalizeCode(asignacion.materia.codigo);
      const grupo = safeStr(tab.nombre);
      const key = `${cod}||${grupo}`;

      if (!entriesByKey.has(key)) {
        entriesByKey.set(key, {
          key,
          dictaEn: tab.tipo === 'service' ? 'SERVICIO' : 'INDUSTRIAL',
          descripcion: safeStr(asignacion.materia.nombre || 'SIN NOMBRE'),
          codigo: cod,
          grupo,
          slots: [],
        });
      }

      const parsed = parseCellId(cellId);
      entriesByKey.get(key).slots.push({
        cellId,
        dia: parsed.dia,
        diaIndex: parsed.diaIndex,
        bloqueId: parsed.bloqueId,
        bloqueIndex: parsed.bloqueIndex,
        tipo: asignacion.tipo === 'L' ? 'L' : 'T',
        salon: safeStr(asignacion.salon || ''),
      });
    });
  });

  // Ordenar: primero por código, luego por grupo, para mantener fusiones agrupadas
  const rawRows = Array.from(entriesByKey.values()).sort(
    (a, b) => a.codigo.localeCompare(b.codigo) || a.grupo.localeCompare(b.grupo)
  );

  // Al igual que el reporte oficial UTP, si una clase está fusionada en dos grupos
  // en el mismo bloque/hora, solo se cuentan las horas en la primera fila (0/0/0 en la fusionada).
  const countedSlots = new Set();
  const rows = rawRows.map((row, index) => {
    let teo = 0;
    let lab = 0;
    row.slots.forEach((s) => {
      const slotKey = `${s.cellId}||${row.codigo}`;
      if (!countedSlots.has(slotKey)) {
        countedSlots.add(slotKey);
        if (s.tipo === 'L') lab++;
        else teo++;
      }
    });
    return {
      no: index + 1,
      ...row,
      teo,
      lab,
      total: teo + lab,
    };
  });

  const uniqueSlotIds = new Set();
  let totalTeo = 0;
  let totalLab = 0;
  rows.forEach((r) => {
    totalTeo += r.teo;
    totalLab += r.lab;
    r.slots.forEach((s) => uniqueSlotIds.add(s.cellId));
  });

  const totalAcademica = totalTeo + totalLab;
  const extraord = Number(docente?.horasExtraord) || 0;
  const adHonoren = Number(docente?.horasAdHonoren) || 0;
  const adicionales = Number(docente?.horasAdicionales) || 0;
  const horasAdmin = Number(docente?.horasAdmin) || 0;
  const totalGeneral = totalAcademica + extraord + adHonoren + adicionales;
  const horasRequeridas = Number(docente?.horasTope) || 0;
  const diferencia = totalGeneral - horasRequeridas;

  return {
    rows,
    totalTeo,
    totalLab,
    totalAcademica,
    horasAdmin,
    extraord,
    adHonoren,
    adicionales,
    totalGeneral,
    horasRequeridas,
    diferencia,
    uniqueSlots: uniqueSlotIds.size,
  };
};

// ─────────────────────────────────────────────
// 1. REPORTE DE HORARIO DE CLASES (FORMATO UTP VERTICAL)
// ─────────────────────────────────────────────
export const downloadGroupSchedule = (tab, format = 'pdf', options = {}) => {
  if (!tab) return;
  const meta = { ...DEFAULT_REPORT_META, ...(options.reportMeta || {}) };
  const periodo = options.periodo || tab.periodo || '1er Semestre';
  const allTabs = Array.isArray(options.allTabs) ? options.allTabs : [];
  const nombreGrupo = safeStr(tab.nombre || 'Sin_Nombre');
  const carrera = safeStr(tab.config?.carrera || (tab.tipo === 'service' ? 'SERVICIO' : ''));
  const facultad = safeStr(tab.config?.facultad || meta.facultad);
  const anioCalendario = safeStr(tab.config?.anioCalendario || meta.anioCalendario);
  const semestreLabel = `${getPeriodoAbrev(periodo)} ${anioCalendario}`.trim();
  const anioLabel = [safeStr(tab.config?.anio || ''), safeStr(tab.config?.turno || '')]
    .filter(Boolean)
    .join(' ');

  // Mapear asignaturas únicas presentes en el horario del grupo
  const subjectMap = new Map();
  Object.entries(tab.horario || {}).forEach(([cellId, asig]) => {
    if (!asig?.materia) return;
    const cod = normalizeCode(asig.materia.codigo);
    if (!subjectMap.has(cod)) {
      subjectMap.set(cod, {
        no: subjectMap.size + 1,
        codigo: cod,
        codHora: safeStr(asig.materia.codHora || ''),
        nombre: safeStr(asig.materia.nombre || 'SIN NOMBRE'),
        docenteTeo: '',
        docenteLab: '',
        aulasPorDia: [],
        fusiones: new Set(),
      });
    }
    const item = subjectMap.get(cod);
    const tipo = asig.tipo === 'L' ? 'L' : 'T';
    if (tipo === 'T' && asig.docente?.nombre) item.docenteTeo = safeStr(asig.docente.nombre);
    if (tipo === 'L' && asig.docente?.nombre) item.docenteLab = safeStr(asig.docente.nombre);
    if (!item.docenteTeo && asig.docente?.nombre) item.docenteTeo = safeStr(asig.docente.nombre);

    const parsed = parseCellId(cellId);
    const abrev = diasAbrevHorario[parsed.dia] || parsed.dia;
    const salonTag = asig.salon ? ` (${safeStr(asig.salon)})` : '';
    const entryLabel = `${abrev}${salonTag}`;
    if (!item.aulasPorDia.includes(entryLabel)) item.aulasPorDia.push(entryLabel);

    // Detectar fusiones con otros grupos del mismo periodo
    if (asig.docente?.id && allTabs.length > 0) {
      allTabs.forEach((otherTab) => {
        if (safeStr(otherTab.id) === safeStr(tab.id)) return;
        const otherAsig = otherTab?.horario?.[cellId];
        if (
          otherAsig &&
          safeStr(otherAsig.docente?.id) === safeStr(asig.docente.id) &&
          normalizeCode(otherAsig.materia?.codigo) === cod
        ) {
          item.fusiones.add(safeStr(otherTab.nombre));
        }
      });
    }
  });

  const subjects = Array.from(subjectMap.values());
  const codeToNo = {};
  subjects.forEach((s) => {
    codeToNo[s.codigo] = s.no;
  });

  const gridBody = bloquesHorarios.map((b) => {
    const row = [`${b.inicio} - ${b.fin}`];
    diasReporte.forEach((d) => {
      const cellId = `${d}-${b.id}`;
      const asig = tab.horario?.[cellId];
      if (asig?.materia) {
        const cod = normalizeCode(asig.materia.codigo);
        const no = codeToNo[cod] || '';
        const tipo = asig.tipo === 'L' ? 'L' : 'T';
        const salon = safeStr(asig.salon || '').trim();
        row.push(`${no}(${tipo})/${salon}`);
      } else {
        row.push('');
      }
    });
    return row;
  });

  const legendBody = subjects.map((s) => {
    const fusionText =
      s.fusiones.size > 0 ? `\nFusión con: ${Array.from(s.fusiones).join(', ')}` : '';
    const profLine = s.docenteTeo || 'SIN ASIGNAR';
    const aulasLine = s.aulasPorDia.length > 0 ? `${s.aulasPorDia.join(', ')},` : '';
    return [
      String(s.no),
      `${s.nombre}${fusionText}`,
      s.codigo,
      s.codHora,
      aulasLine ? `${profLine}\n${aulasLine}` : profLine,
    ];
  });

  // Rellenar hasta 12 filas para conservar la apariencia del formulario oficial UTP
  const minLegendRows = 12;
  while (legendBody.length < minLegendRows) {
    legendBody.push(['', '', '', '', '']);
  }

  const labProfs = subjects
    .filter((s) => s.docenteLab)
    .map((s) => `- ${s.codigo}(L) ${s.docenteLab}`);

  if (format === 'pdf') {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageW = doc.internal.pageSize.getWidth();
    const fechaHoy = formatFechaDDMMYYYY();

    // Encabezado oficial
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(fechaHoy, 12, 13);
    doc.text('Página 1 de 1', pageW - 12, 13, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('UNIVERSIDAD TECNOLÓGICA DE PANAMÁ', pageW / 2, 14, { align: 'center' });
    doc.setFontSize(10.5);
    doc.text('HORARIO DE CLASES', pageW / 2, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(meta.sede, pageW / 2, 25, { align: 'center' });
    doc.text(meta.centroRegional, pageW / 2, 30, { align: 'center' });
    doc.setFontSize(9.5);
    doc.text(facultad.toUpperCase(), pageW / 2, 36.5, { align: 'center' });

    // Metadatos con líneas inferiores
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('Carrera', 12, 44);
    doc.setFont('helvetica', 'bold');
    doc.text(carrera.toUpperCase(), 29, 44);
    doc.line(28, 45, 132, 45);

    doc.setFont('helvetica', 'normal');
    doc.text('Semestre', 138, 44);
    doc.setFont('helvetica', 'bold');
    doc.text(semestreLabel, 155, 44);
    doc.line(154, 45, pageW - 12, 45);

    doc.setFont('helvetica', 'normal');
    doc.text('Grupo', 12, 50);
    doc.setFont('helvetica', 'bold');
    doc.text(nombreGrupo, 29, 50);
    doc.line(28, 51, 95, 51);

    doc.setFont('helvetica', 'normal');
    doc.text('Año', 138, 50);
    doc.setFont('helvetica', 'bold');
    doc.text(anioLabel, 155, 50);
    doc.line(154, 51, pageW - 12, 51);

    // Cuadrícula semanal (Lunes a Domingo)
    doc.autoTable({
      head: [['Hora', ...diasReporte]],
      body: gridBody,
      startY: 55,
      margin: { left: 10, right: 10 },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 6.5,
        cellPadding: 1,
        halign: 'center',
        valign: 'middle',
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        textColor: [0, 0, 0],
        minCellHeight: 5.5,
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: 7.5,
        lineColor: [0, 0, 0],
        lineWidth: 0.3,
      },
      columnStyles: {
        0: { cellWidth: 26, fontSize: 5.8, fontStyle: 'bold' },
        1: { cellWidth: 23.4 },
        2: { cellWidth: 23.4 },
        3: { cellWidth: 23.4 },
        4: { cellWidth: 23.4 },
        5: { cellWidth: 23.4 },
        6: { cellWidth: 23.4 },
        7: { cellWidth: 23.4 },
      },
    });

    // Tabla inferior de Asignaturas / Fusiones / Docentes
    const afterGridY = (doc.lastAutoTable?.finalY || 168) + 3;
    doc.autoTable({
      head: [['No.', 'Asignatura/Fusiones', 'C. Asig.', 'C. Hora', 'Profesor de Teoría / Aula']],
      body: legendBody,
      startY: afterGridY,
      margin: { left: 10, right: 10 },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 1.2,
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        textColor: [0, 0, 0],
        minCellHeight: 6.8,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center',
        lineColor: [0, 0, 0],
        lineWidth: 0.3,
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 78, halign: 'left' },
        2: { cellWidth: 18, halign: 'center' },
        3: { cellWidth: 16, halign: 'center' },
        4: { cellWidth: 68, halign: 'left', fontSize: 6.8 },
      },
    });

    const footerY = (doc.lastAutoTable?.finalY || 265) + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Prof. de', 12, footerY);
    doc.text('Laboratorios:', 12, footerY + 3.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const labLine = labProfs.length > 0 ? labProfs.join('     ') : '—';
    const wrappedLabs = doc.splitTextToSize(labLine, pageW - 46);
    doc.text(wrappedLabs, 34, footerY);

    doc.save(`Horario_Grupo_${nombreGrupo.replace(/\s+/g, '_')}.pdf`);
  } else {
    const aoa = [
      [formatFechaDDMMYYYY(), '', 'UNIVERSIDAD TECNOLÓGICA DE PANAMÁ', '', '', '', '', 'Página 1 de 1'],
      ['', '', 'HORARIO DE CLASES'],
      ['', '', meta.sede],
      ['', '', meta.centroRegional],
      ['', '', facultad.toUpperCase()],
      [],
      ['Carrera:', carrera, '', '', '', 'Semestre:', semestreLabel],
      ['Grupo:', nombreGrupo, '', '', '', 'Año:', anioLabel],
      [],
      ['Hora', ...diasReporte],
      ...gridBody,
      [],
      ['No.', 'Asignatura/Fusiones', 'C. Asig.', 'C. Hora', 'Profesor de Teoría / Aula'],
      ...subjects.map((s) => [
        s.no,
        s.fusiones.size > 0
          ? `${s.nombre} (Fusión: ${Array.from(s.fusiones).join(', ')})`
          : s.nombre,
        s.codigo,
        s.codHora,
        `${s.docenteTeo || 'SIN ASIGNAR'} ${s.aulasPorDia.join(', ')}`.trim(),
      ]),
      [],
      ['Prof. de Laboratorios:', labProfs.join('  |  ') || '—'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 18 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Horario');
    XLSX.writeFile(wb, `Horario_Grupo_${nombreGrupo.replace(/\s+/g, '_')}.xlsx`);
  }
};

// ─────────────────────────────────────────────
// 2. REPORTE HORARIO DEL DOCENTE (FORMATO UTP HORIZONTAL)
// ─────────────────────────────────────────────
const renderTeacherPage = (doc, docente, tabs, pageNum, totalPages, options = {}) => {
  const meta = { ...DEFAULT_REPORT_META, ...(options.reportMeta || {}) };
  const periodo = options.periodo || '1er Semestre';
  const periodoLabel = getPeriodoLabel(periodo, meta.anioCalendario);
  const load = computeTeacherLoad(docente, tabs);
  const pageW = doc.internal.pageSize.getWidth();

  // Encabezado
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('UNIVERSIDAD TECNOLÓGICA DE PANAMÁ', pageW / 2, 11, { align: 'center' });
  doc.setFontSize(10);
  doc.text('HORARIO DEL DOCENTE', pageW / 2, 16, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Página ${pageNum} de ${totalPages}`, pageW - 10, 12, { align: 'right' });

  // Bloque de datos (3 columnas)
  const leftFields = [
    ['NOMBRE', safeStr(docente.nombre).toUpperCase()],
    ['CÉDULA', safeStr(docente.cedula)],
    ['S. SOCIAL', safeStr(docente.seguroSocial)],
    ['DEDICACIÓN', safeStr(docente.dedicacion)],
    ['CATEGORÍA', safeStr(docente.clasificacion).toUpperCase()],
  ];

  doc.setFontSize(7.8);
  leftFields.forEach(([label, val], i) => {
    const y = 23 + i * 4.4;
    doc.setFont('helvetica', 'normal');
    doc.text(label, 10, y);
    doc.setFont('helvetica', 'bold');
    doc.text(val, 33, y);
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(meta.sede, pageW / 2, 24, { align: 'center' });
  doc.text(meta.facultad.toUpperCase(), pageW / 2, 28.5, { align: 'center' });

  const rightFields = [
    ['VÁLIDO DESDE', safeStr(meta.validoDesde)],
    ['IMPRESO', formatFechaHora()],
    ['PROGRAMA', safeStr(meta.programa)],
    ['PERIODO', periodoLabel],
    ['No. POSICIÓN', safeStr(docente.posicion)],
  ];
  doc.setFontSize(7.8);
  rightFields.forEach(([label, val], i) => {
    const y = 23 + i * 4.4;
    doc.setFont('helvetica', 'normal');
    doc.text(label, pageW - 72, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(val, pageW - 69, y);
  });

  // Recordar la página actual para dibujar izquierda y derecha lado a lado sin saltar de página
  const thisPage = doc.internal.getCurrentPageInfo().pageNumber;

  // --- COLUMNA IZQUIERDA: Tabla de asignaturas ---
  const courseRows = load.rows.map((r) => [
    String(r.no),
    r.dictaEn,
    r.descripcion,
    r.codigo,
    r.grupo,
    String(r.teo),
    String(r.lab),
    String(r.total),
  ]);
  while (courseRows.length < 12) {
    courseRows.push(['', '', '', '', '', '', '', '']);
  }

  doc.autoTable({
    head: [['No.', 'DICTA EN', 'DESCRIPCIÓN DE LA ASIGNATURA', 'ASIG.', 'GRUPO', 'TEO', 'LAB', 'TOTAL']],
    body: courseRows,
    startY: 46,
    margin: { left: 8, right: 115, bottom: 5 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 6.5,
      cellPadding: 0.9,
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
      minCellHeight: 5.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 6.3,
      lineColor: [0, 0, 0],
      lineWidth: 0.3,
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 19, halign: 'center', fontSize: 5.8 },
      2: { cellWidth: 82, halign: 'left' },
      3: { cellWidth: 13, halign: 'center' },
      4: { cellWidth: 17, halign: 'center' },
      5: { cellWidth: 10, halign: 'center' },
      6: { cellWidth: 10, halign: 'center' },
      7: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
    },
  });

  const afterCoursesY = doc.lastAutoTable?.finalY || 114;

  // Fila Académica
  doc.autoTable({
    body: [['', 'Académica', String(load.totalAcademica)]],
    startY: afterCoursesY,
    margin: { left: 8, right: 119, bottom: 5 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 1,
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
    },
    columnStyles: {
      0: { cellWidth: 134, lineWidth: 0 },
      1: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
      2: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
    },
  });

  // Cargo de investigación, extensión o administración
  const adminRows = [
    [safeStr(docente.cargoAdmin), safeStr(docente.codigoAdmin), String(load.horasAdmin)],
    ['', '', ''],
    ['', '', ''],
    ['', '', ''],
    ['', '', ''],
  ];
  doc.autoTable({
    head: [['CARGO DE INVESTIGACIÓN, EXTENSIÓN O ADMINISTRACIÓN', 'CÓDIGO', '']],
    body: adminRows,
    startY: (doc.lastAutoTable?.finalY || 120) + 1.5,
    margin: { left: 8, right: 119, bottom: 5 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 6.5,
      cellPadding: 0.9,
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
      minCellHeight: 4.8,
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 6.5,
      lineColor: [0, 0, 0],
      lineWidth: 0.3,
    },
    columnStyles: {
      0: { cellWidth: 134, halign: 'left' },
      1: { cellWidth: 24, halign: 'center' },
      2: { cellWidth: 12, halign: 'center' },
    },
  });

  const bottomStartY = (doc.lastAutoTable?.finalY || 152) + 2;

  // Caja de OBSERVACIÓN (izquierda)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.rect(8, bottomStartY, 126, 40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('OBSERVACIÓN', 10, bottomStartY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  if (docente.observacion) {
    const wrappedObs = doc.splitTextToSize(safeStr(docente.observacion), 120);
    doc.text(wrappedObs, 10, bottomStartY + 9);
  }

  // Cuadro resumen de horas (incluye Horas Requeridas y Diferencia solicitadas)
  const diffColor =
    load.horasRequeridas === 0
      ? [60, 60, 60]
      : load.diferencia < 0
      ? [180, 0, 0]
      : load.diferencia > 0
      ? [180, 90, 0]
      : [0, 120, 0];

  doc.autoTable({
    body: [
      ['Extraord.', String(load.extraord)],
      ['AdHonoren', String(load.adHonoren)],
      ['Adicionales', String(load.adicionales)],
      ['TOTAL', String(load.totalGeneral)],
      ['Requeridas', load.horasRequeridas > 0 ? String(load.horasRequeridas) : '—'],
      [
        'Diferencia',
        load.horasRequeridas > 0
          ? `${load.diferencia > 0 ? '+' : ''}${load.diferencia}`
          : '—',
      ],
    ],
    startY: bottomStartY,
    margin: { left: 136, right: 119, bottom: 5 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7,
      cellPadding: 1,
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
      minCellHeight: 6.2,
    },
    columnStyles: {
      0: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      1: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.row.index === 3) {
        data.cell.styles.fillColor = [235, 240, 245];
      }
      if (data.row.index === 4) {
        data.cell.styles.fillColor = [255, 248, 225];
      }
      if (data.row.index === 5) {
        data.cell.styles.fillColor = [245, 245, 245];
        if (data.column.index === 1) data.cell.styles.textColor = diffColor;
      }
    },
  });

  // --- COLUMNA DERECHA: Cuadrícula compacta semanal ---
  doc.setPage(thisPage);

  const cellMap = {};
  load.rows.forEach((r) => {
    r.slots.forEach((s) => {
      if (!cellMap[s.cellId]) cellMap[s.cellId] = [];
      cellMap[s.cellId].push({ no: r.no, tipo: s.tipo, salon: s.salon });
    });
  });

  const rightGridRows = bloquesHorarios.map((b) => {
    const row = [b.corto];
    diasReporte.forEach((d) => {
      const cellId = `${d}-${b.id}`;
      const hits = cellMap[cellId];
      if (!hits || hits.length === 0) {
        row.push('');
      } else {
        const nos = [...new Set(hits.map((h) => h.no))].join('/');
        const tipo = hits[0].tipo;
        const salones = [...new Set(hits.map((h) => h.salon).filter(Boolean))].join('/');
        row.push(`${nos}(${tipo})(${salones})`);
      }
    });
    return row;
  });

  doc.autoTable({
    head: [['Hora', ...diasColDocente]],
    body: rightGridRows,
    startY: 46,
    margin: { left: 184, right: 8, bottom: 5 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 5.2,
      cellPadding: 0.5,
      halign: 'center',
      valign: 'middle',
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
      minCellHeight: 7.2,
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: 6.8,
      lineColor: [0, 0, 0],
      lineWidth: 0.3,
    },
    columnStyles: {
      0: { cellWidth: 16, fontSize: 5.1, fontStyle: 'bold' },
      1: { cellWidth: 12.7 },
      2: { cellWidth: 12.7 },
      3: { cellWidth: 12.7 },
      4: { cellWidth: 12.7 },
      5: { cellWidth: 12.7 },
      6: { cellWidth: 12.7 },
      7: { cellWidth: 12.7 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index > 0) {
        const txt = safeStr(data.cell.raw);
        if (txt.includes('/')) {
          data.cell.styles.fillColor = [243, 232, 255];
          data.cell.styles.textColor = [90, 0, 140];
        }
      }
    },
  });
};

export const downloadTeacherSchedule = (docente, tabs, format = 'pdf', options = {}) => {
  if (!docente) return;
  const meta = { ...DEFAULT_REPORT_META, ...(options.reportMeta || {}) };
  const periodo = options.periodo || '1er Semestre';
  const nombreDocente = safeStr(docente.nombre || 'Docente');

  if (format === 'pdf') {
    const doc = new jsPDF('l', 'mm', 'a4');
    renderTeacherPage(doc, docente, tabs, 1, 1, { reportMeta: meta, periodo });
    doc.save(`Horario_Docente_${nombreDocente.replace(/[\s,]+/g, '_')}.pdf`);
  } else {
    const load = computeTeacherLoad(docente, tabs);
    const aoa = [
      ['UNIVERSIDAD TECNOLÓGICA DE PANAMÁ', '', '', 'HORARIO DEL DOCENTE'],
      ['NOMBRE:', docente.nombre, 'CÉDULA:', docente.cedula || '', 'PERIODO:', getPeriodoLabel(periodo, meta.anioCalendario)],
      ['S. SOCIAL:', docente.seguroSocial || '', 'DEDICACIÓN:', docente.dedicacion || '', 'No. POSICIÓN:', docente.posicion || ''],
      ['CATEGORÍA:', docente.clasificacion || '', 'HORAS REQUERIDAS:', load.horasRequeridas, 'DIFERENCIA:', load.horasRequeridas > 0 ? load.diferencia : 'N/A'],
      [],
      ['No.', 'DICTA EN', 'DESCRIPCIÓN DE LA ASIGNATURA', 'ASIG.', 'GRUPO', 'TEO', 'LAB', 'TOTAL'],
      ...load.rows.map((r) => [r.no, r.dictaEn, r.descripcion, r.codigo, r.grupo, r.teo, r.lab, r.total]),
      ['', '', '', '', 'TOTAL ACADÉMICA', load.totalTeo, load.totalLab, load.totalAcademica],
      ['', '', '', '', 'EXTRAORDINARIAS', '', '', load.extraord],
      ['', '', '', '', 'AD HONOREM', '', '', load.adHonoren],
      ['', '', '', '', 'ADICIONALES', '', '', load.adicionales],
      ['', '', '', '', 'TOTAL GENERAL', '', '', load.totalGeneral],
      ['', '', '', '', 'HORAS REQUERIDAS', '', '', load.horasRequeridas],
      ['', '', '', '', 'DIFERENCIA', '', '', load.diferencia],
      [],
      ['Hora', ...diasReporte],
      ...bloquesHorarios.map((b) => {
        const row = [`${b.inicio} - ${b.fin}`];
        diasReporte.forEach((d) => {
          const cellId = `${d}-${b.id}`;
          const hits = [];
          load.rows.forEach((r) => {
            r.slots.forEach((s) => {
              if (s.cellId === cellId) hits.push({ no: r.no, tipo: s.tipo, salon: s.salon, codigo: r.codigo });
            });
          });
          if (!hits.length) row.push('');
          else {
            const nos = [...new Set(hits.map((h) => h.no))].join('/');
            const salones = [...new Set(hits.map((h) => h.salon).filter(Boolean))].join('/');
            row.push(`${nos}(${hits[0].tipo})(${salones}) [${hits[0].codigo}]`);
          }
        });
        return row;
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Horario Docente');
    XLSX.writeFile(wb, `Horario_Docente_${nombreDocente.replace(/[\s,]+/g, '_')}.xlsx`);
  }
};

export const downloadAllTeachersPDF = (docentes = [], tabs = [], options = {}) => {
  const onlyWithLoad = options.onlyWithLoad !== false;
  const sorted = [...docentes].sort((a, b) => safeStr(a.nombre).localeCompare(safeStr(b.nombre)));
  const lista = onlyWithLoad
    ? sorted.filter((d) => computeTeacherLoad(d, tabs).totalAcademica > 0 || (d.horasTope || 0) > 0)
    : sorted;

  if (lista.length === 0) {
    alert('No hay docentes con carga o requerimiento horario para generar el PDF.');
    return;
  }

  const doc = new jsPDF('l', 'mm', 'a4');
  lista.forEach((d, idx) => {
    if (idx > 0) doc.addPage();
    renderTeacherPage(doc, d, tabs, idx + 1, lista.length, options);
  });

  const periodo = options.periodo || 'Periodo';
  doc.save(`Horarios_Docentes_${periodo.replace(/\s+/g, '_')}.pdf`);
};

// ─────────────────────────────────────────────
// 3. REPORTE DE HORAS POR PROFESOR (ASIGNADAS VS REQUERIDAS + DIFERENCIA)
// ─────────────────────────────────────────────
export const buildProfessorHoursRows = (docentes = [], tabs = []) => {
  return [...docentes]
    .sort((a, b) => safeStr(a.nombre).localeCompare(safeStr(b.nombre)))
    .map((d) => {
      const load = computeTeacherLoad(d, tabs);
      const estado =
        load.horasRequeridas === 0
          ? load.totalGeneral > 0
            ? 'Sin meta definida'
            : 'Sin asignación'
          : load.diferencia === 0
          ? 'Completo'
          : load.diferencia < 0
          ? 'Faltan horas'
          : 'Excedido';

      const cursosResumen = load.rows
        .map((r) => `${r.codigo} ${r.grupo} (${r.total}h)`)
        .join(', ');

      return {
        id: d.id,
        cedula: safeStr(d.cedula),
        nombre: safeStr(d.nombre),
        dedicacion: safeStr(d.dedicacion),
        clasificacion: safeStr(d.clasificacion),
        horasTeo: load.totalTeo,
        horasLab: load.totalLab,
        horasAsignadas: load.totalGeneral,
        horasRequeridas: load.horasRequeridas,
        diferencia: load.diferencia,
        estado,
        cursosResumen,
      };
    });
};

export const downloadProfessorHoursReport = (
  docentes = [],
  tabs = [],
  periodo = '1er Semestre',
  format = 'excel',
  options = {}
) => {
  const meta = { ...DEFAULT_REPORT_META, ...(options.reportMeta || {}) };
  const rows = buildProfessorHoursRows(docentes, tabs);
  if (rows.length === 0) return alert('No hay docentes registrados.');

  const totalAsig = rows.reduce((acc, r) => acc + r.horasAsignadas, 0);
  const totalReq = rows.reduce((acc, r) => acc + r.horasRequeridas, 0);
  const totalDif = totalAsig - totalReq;

  if (format === 'pdf') {
    const doc = new jsPDF('l', 'mm', 'a4');
    const pageW = doc.internal.pageSize.getWidth();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('UNIVERSIDAD TECNOLÓGICA DE PANAMÁ', pageW / 2, 12, { align: 'center' });
    doc.setFontSize(10);
    doc.text(
      `REPORTE DE HORAS POR DOCENTE — ${meta.facultad.toUpperCase()} (${getPeriodoLabel(periodo, meta.anioCalendario)})`,
      pageW / 2,
      18,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Generado: ${formatFechaHora()}`, 12, 23);

    doc.autoTable({
      head: [[
        'Cédula',
        'Docente',
        'Categoría / Dedicación',
        'Teo',
        'Lab',
        'Asignadas',
        'Requeridas',
        'Diferencia',
        'Estado',
        'Cursos / Grupos',
      ]],
      body: [
        ...rows.map((r) => [
          r.cedula,
          r.nombre,
          [r.clasificacion, r.dedicacion].filter(Boolean).join(' / '),
          String(r.horasTeo),
          String(r.horasLab),
          String(r.horasAsignadas),
          String(r.horasRequeridas),
          `${r.diferencia > 0 ? '+' : ''}${r.diferencia}`,
          r.estado,
          r.cursosResumen,
        ]),
        [
          '',
          'TOTAL GENERAL',
          '',
          String(rows.reduce((a, r) => a + r.horasTeo, 0)),
          String(rows.reduce((a, r) => a + r.horasLab, 0)),
          String(totalAsig),
          String(totalReq),
          `${totalDif > 0 ? '+' : ''}${totalDif}`,
          '',
          '',
        ],
      ],
      startY: 26,
      margin: { left: 8, right: 8 },
      theme: 'grid',
      styles: { fontSize: 6.8, cellPadding: 1.2, valign: 'middle' },
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], halign: 'center' },
      columnStyles: {
        3: { halign: 'center', cellWidth: 10 },
        4: { halign: 'center', cellWidth: 10 },
        5: { halign: 'center', cellWidth: 17, fontStyle: 'bold' },
        6: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
        7: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
        8: { halign: 'center', cellWidth: 23 },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === rows.length) {
          data.cell.styles.fillColor = [235, 240, 245];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.section === 'body' && data.column.index === 7 && data.row.index < rows.length) {
          const dif = rows[data.row.index].diferencia;
          if (rows[data.row.index].horasRequeridas > 0) {
            data.cell.styles.textColor = dif < 0 ? [180, 0, 0] : dif > 0 ? [180, 90, 0] : [0, 120, 0];
          }
        }
      },
    });
    doc.save(`Reporte_Horas_Docentes_${periodo.replace(/\s+/g, '_')}.pdf`);
  } else {
    const headers = [
      'Cédula',
      'Docente',
      'Dedicación',
      'Categoría',
      'Horas Teoría',
      'Horas Lab.',
      'Horas Asignadas',
      'Horas Requeridas',
      'Diferencia (Asig. - Req.)',
      'Estado',
      'Cursos / Grupos',
    ];
    const data = rows.map((r) => [
      r.cedula,
      r.nombre,
      r.dedicacion,
      r.clasificacion,
      r.horasTeo,
      r.horasLab,
      r.horasAsignadas,
      r.horasRequeridas,
      r.diferencia,
      r.estado,
      r.cursosResumen,
    ]);
    data.push([
      '',
      'TOTAL GENERAL',
      '',
      '',
      rows.reduce((a, r) => a + r.horasTeo, 0),
      rows.reduce((a, r) => a + r.horasLab, 0),
      totalAsig,
      totalReq,
      totalDif,
      '',
      '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet([
      [`REPORTE DE HORAS POR DOCENTE - ${meta.facultad.toUpperCase()}`],
      [`Periodo: ${getPeriodoLabel(periodo, meta.anioCalendario)}`, `Generado: ${formatFechaHora()}`],
      [],
      headers,
      ...data,
    ]);
    ws['!cols'] = [
      { wch: 16 }, { wch: 30 }, { wch: 16 }, { wch: 28 },
      { wch: 12 }, { wch: 11 }, { wch: 15 }, { wch: 15 },
      { wch: 20 }, { wch: 18 }, { wch: 42 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Horas Docentes');
    XLSX.writeFile(wb, `Reporte_Horas_Docentes_${periodo.replace(/\s+/g, '_')}.xlsx`);
  }
};

// ─────────────────────────────────────────────
// 4. REPORTE FII MULTI-HOJA (SIN ASIGNAR ESTRICTO FII + GENERAL + HORAS DOCENTES)
// ─────────────────────────────────────────────
export const downloadFIIReport = (
  tabs = [],
  planEstudios = [],
  docentes = [],
  periodo = '1er Semestre',
  options = {}
) => {
  if (!tabs || tabs.length === 0) return alert('No hay horarios creados en este periodo.');
  const meta = { ...DEFAULT_REPORT_META, ...(options.reportMeta || {}) };

  const allFIIRows = [];
  tabs.forEach((tab) => {
    // Estricto: solo grupos regulares de la Facultad Industrial (excluye 'service')
    if (tab?.tipo === 'service') return;

    Object.entries(tab?.horario || {}).forEach(([cellId, asignacion]) => {
      if (!asignacion?.materia) return;
      if (!resolveEsFII(asignacion, tab, planEstudios)) return;

      const parsed = parseCellId(cellId);
      const bloque = bloquesHorarios.find((b) => b.id === parsed.bloqueId);
      const horarioStr = bloque ? `${bloque.inicio} - ${bloque.fin}` : '??';
      const tieneDocente = Boolean(asignacion.docente && asignacion.docente.id);

      allFIIRows.push({
        estado: tieneDocente ? 'OK' : 'FALTANTE',
        grupo: safeStr(tab.nombre),
        carrera: safeStr(tab.config?.carrera || ''),
        codigo: normalizeCode(asignacion.materia.codigo),
        materia: safeStr(asignacion.materia.nombre),
        tipo: asignacion.tipo === 'L' ? 'L' : 'T',
        dia: parsed.dia,
        hora: horarioStr,
        docente: tieneDocente ? safeStr(asignacion.docente.nombre) : 'SIN ASIGNAR',
        salon: safeStr(asignacion.salon || 'S/A'),
        diaIndex: parsed.diaIndex,
        bloqueIndex: parsed.bloqueIndex,
      });
    });
  });

  if (allFIIRows.length === 0 && (!docentes || docentes.length === 0)) {
    return alert("No se encontraron materias marcadas como 'Facultad Industrial' (FII) en grupos regulares.");
  }

  // Ordenamiento numérico por día y bloque horario (corrige el orden alfabético previo)
  const sortRows = (a, b) =>
    a.grupo.localeCompare(b.grupo) ||
    a.diaIndex - b.diaIndex ||
    a.bloqueIndex - b.bloqueIndex;

  const unassignedFII = allFIIRows.filter((r) => r.estado === 'FALTANTE').sort(sortRows);
  const allSorted = [...allFIIRows].sort((a, b) => {
    if (a.estado === 'FALTANTE' && b.estado !== 'FALTANTE') return -1;
    if (a.estado !== 'FALTANTE' && b.estado === 'FALTANTE') return 1;
    return sortRows(a, b);
  });

  const wb = XLSX.utils.book_new();

  // Hoja 1: Solo materias sin asignar (estrictamente FII)
  const wsUnassigned = XLSX.utils.aoa_to_sheet([
    ['MATERIAS SIN ASIGNAR DOCENTE — SOLO FACULTAD DE INGENIERÍA INDUSTRIAL (FII)'],
    [`Periodo: ${getPeriodoLabel(periodo, meta.anioCalendario)}`, `Generado: ${formatFechaHora()}`, `Total bloques pendientes: ${unassignedFII.length}`],
    [],
    ['Grupo (FII)', 'Carrera', 'Código', 'Materia', 'Tipo', 'Día', 'Hora', 'Salón'],
    ...unassignedFII.map((r) => [r.grupo, r.carrera, r.codigo, r.materia, r.tipo, r.dia, r.hora, r.salon]),
  ]);
  wsUnassigned['!cols'] = [
    { wch: 14 }, { wch: 30 }, { wch: 10 }, { wch: 36 },
    { wch: 6 }, { wch: 12 }, { wch: 18 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsUnassigned, 'Sin Asignar FII');

  // Hoja 2: Todas las asignaciones FII
  const wsAll = XLSX.utils.aoa_to_sheet([
    ['REPORTE GENERAL DE ASIGNACIONES — FACULTAD INDUSTRIAL (FII)'],
    [`Periodo: ${getPeriodoLabel(periodo, meta.anioCalendario)}`, `Generado: ${formatFechaHora()}`],
    [],
    ['Estado', 'Grupo', 'Carrera', 'Código', 'Materia', 'Tipo', 'Día', 'Hora', 'Docente', 'Salón'],
    ...allSorted.map((r) => [
      r.estado, r.grupo, r.carrera, r.codigo, r.materia, r.tipo, r.dia, r.hora, r.docente, r.salon,
    ]),
  ]);
  wsAll['!cols'] = [
    { wch: 11 }, { wch: 14 }, { wch: 28 }, { wch: 10 }, { wch: 34 },
    { wch: 6 }, { wch: 12 }, { wch: 18 }, { wch: 28 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAll, 'Asignaciones FII');

  // Hoja 3: Horas por docente (Asignadas vs Requeridas + Diferencia)
  const profRows = buildProfessorHoursRows(docentes, tabs);
  const wsProf = XLSX.utils.aoa_to_sheet([
    ['RESUMEN DE HORAS POR DOCENTE (ASIGNADAS VS. REQUERIDAS)'],
    [`Periodo: ${getPeriodoLabel(periodo, meta.anioCalendario)}`, `Generado: ${formatFechaHora()}`],
    [],
    ['Cédula', 'Docente', 'Horas Teoría', 'Horas Lab.', 'Horas Asignadas', 'Horas Requeridas', 'Diferencia', 'Estado', 'Cursos / Grupos'],
    ...profRows.map((r) => [
      r.cedula, r.nombre, r.horasTeo, r.horasLab, r.horasAsignadas, r.horasRequeridas, r.diferencia, r.estado, r.cursosResumen,
    ]),
  ]);
  wsProf['!cols'] = [
    { wch: 16 }, { wch: 30 }, { wch: 12 }, { wch: 11 }, { wch: 15 },
    { wch: 15 }, { wch: 12 }, { wch: 18 }, { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(wb, wsProf, 'Horas Docentes');

  XLSX.writeFile(wb, `Reporte_FII_${periodo.replace(/\s+/g, '_')}.xlsx`);
};