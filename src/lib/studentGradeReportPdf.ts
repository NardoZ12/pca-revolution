export interface StudentGradeReportEntry {
  courseTitle: string;
  topicTitle: string;
  type: string;
  grade: number;
  status: string;
  date: string;
}

const windows1252Extra = new Map<number, number>([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84],
  [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88],
  [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
  [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93],
  [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

function windows1252Byte(character: string): number {
  const codePoint = character.codePointAt(0) ?? 0x3f;
  if (codePoint <= 0x7f || (codePoint >= 0xa0 && codePoint <= 0xff)) return codePoint;
  return windows1252Extra.get(codePoint) ?? 0x3f;
}

function pdfLiteral(value: string): string {
  const encoded = Array.from(value, character => {
    const byte = windows1252Byte(character);
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) {
      return `\\${String.fromCharCode(byte)}`;
    }
    if (byte >= 0x20 && byte <= 0x7e) return String.fromCharCode(byte);
    return `\\${byte.toString(8).padStart(3, '0')}`;
  });
  return `(${encoded.join('')})`;
}

function wrapLine(value: string, width = 88): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const parts = word.match(new RegExp(`.{1,${width}}`, 'g')) ?? [''];
    for (const part of parts) {
      if (line && `${line} ${part}`.length > width) {
        lines.push(line);
        line = part;
      } else {
        line = line ? `${line} ${part}` : part;
      }
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result.length ? result : [[]];
}

export function createStudentGradeReportPdf(
  studentName: string,
  averageGrade: number,
  evaluations: readonly StudentGradeReportEntry[],
  generatedAt = new Date(),
): Uint8Array<ArrayBuffer> {
  const evaluationLines = evaluations.length
    ? evaluations.flatMap((evaluation, index) => [
      `Evaluacion ${index + 1}`,
      `Curso: ${evaluation.courseTitle}`,
      `Tema: ${evaluation.topicTitle} | Tipo: ${evaluation.type}`,
      `Nota: ${evaluation.grade} / 100 | Estado: ${evaluation.status}`,
      `Fecha: ${evaluation.date}`,
      '',
    ]).flatMap(line => wrapLine(line))
    : ['No hay calificaciones registradas.'];
  const bodyPages = chunks(evaluationLines, 44);
  const formattedDate = generatedAt.toLocaleDateString('es-DO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const objects: string[] = [];
  const pageObjectIds = bodyPages.map((_, index) => 3 + index * 2);
  const fontObjectId = 3 + bodyPages.length * 2;

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}] /Count ${bodyPages.length} >>`;
  objects[fontObjectId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';

  bodyPages.forEach((lines, index) => {
    const pageLines = [
      'PUNTA CANA ACADEMY - RECORD DE CALIFICACIONES',
      `Estudiante: ${studentName || 'Estudiante'}`,
      `Promedio de evaluaciones docentes: ${evaluations.length > 0 ? `${averageGrade} / 100` : 'Sin evaluaciones'}`,
      `Generado: ${formattedDate}`,
      'Resumen informativo; no es una certificacion oficial.',
      `Pagina ${index + 1} de ${bodyPages.length}`,
      '',
      ...lines,
    ].flatMap(line => wrapLine(line));
    const content = pageLines.map((line, lineIndex) => {
      const fontSize = lineIndex === 0 ? 14 : 9;
      const y = 750 - lineIndex * 13;
      return `BT /F1 ${fontSize} Tf 50 ${y} Td ${pdfLiteral(line)} Tj ET`;
    }).join('\n');
    const pageObjectId = pageObjectIds[index];
    const contentObjectId = pageObjectId + 1;
    objects[pageObjectId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>`;
    objects[contentObjectId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });

  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (let objectId = 1; objectId < objects.length; objectId += 1) {
    offsets[objectId] = document.length;
    document += `${objectId} 0 obj\n${objects[objectId]}\nendobj\n`;
  }
  const xrefOffset = document.length;
  document += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let objectId = 1; objectId < objects.length; objectId += 1) {
    document += `${String(offsets[objectId]).padStart(10, '0')} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(document);
}
