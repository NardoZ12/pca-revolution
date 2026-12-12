import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createStudentGradeReportPdf } from '../src/lib/studentGradeReportPdf.ts';

test('genera un PDF paginado con datos de calificaciones y texto español', () => {
  const evaluations = Array.from({ length: 20 }, (_, index) => ({
    courseTitle: 'Inglés Bilingüe',
    topicTitle: index === 0 ? 'Práctica (oral)' : `Tema ${index + 1}`,
    type: 'Práctica con Docente',
    grade: 95,
    status: 'Aprobado',
    date: '10 de diciembre de 2026',
  }));
  const pdf = new TextDecoder().decode(createStudentGradeReportPdf(
    'José Estudiante',
    95,
    evaluations,
    new Date('2026-12-10T12:00:00.000Z'),
  ));

  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.match(pdf, /\/Count 3/);
  assert.ok(pdf.includes(String.raw`Jos\351 Estudiante`));
  assert.ok(pdf.includes(String.raw`Pr\341ctica \(oral\)`));
  assert.match(pdf, /Nota: 95 \/ 100 \| Estado: Aprobado/);
  const xrefOffset = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)?.[1]);
  assert.equal(pdf.slice(xrefOffset, xrefOffset + 4), 'xref');
});

test('genera un récord válido incluso sin calificaciones', () => {
  const pdf = new TextDecoder().decode(createStudentGradeReportPdf('Estudiante', 0, []));

  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.match(pdf, /Sin evaluaciones/);
  assert.match(pdf, /No hay calificaciones registradas\./);
  assert.match(pdf, /\/Count 1/);
});

test('una nota de cero aparece en el promedio y no como ausencia de evaluación', () => {
  const pdf = new TextDecoder().decode(createStudentGradeReportPdf('Estudiante', 0, [{
    courseTitle: 'Curso',
    topicTitle: 'Práctica',
    type: 'Práctica con Docente',
    grade: 0,
    status: 'Revisión',
    date: 'Hoy',
  }]));

  assert.ok(pdf.includes('Promedio de evaluaciones docentes: 0 / 100'));
  assert.ok(!pdf.includes('Sin evaluaciones'));
});
