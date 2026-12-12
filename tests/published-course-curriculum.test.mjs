import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildPublishedCourseCurriculum } from '../src/lib/publishedCourseCurriculum.ts';

const course = {
  id: 'course-a',
  title: 'Curso docente',
  units: [{
    id: 'unit-a',
    title: 'Unidad',
    description: 'Descripción',
    topics: [{
      id: 'topic-a',
      title: 'Lección',
      durationMinutes: 20,
      videoUrl: 'https://example.test/video',
      slidesUrl: '',
      slidesCount: 0,
      pdfUrl: '',
      hasQuiz: true,
      hasPractice: true,
      practiceInstructions: 'Entrega una práctica.',
      practiceRubric: 'Claridad',
      quizQuestions: [{ question: '¿Respuesta?', options: ['A', 'B'], correctAnswer: 1 }],
    }],
  }],
};

test('publica materiales e instrucciones sin publicar preguntas ni respuestas del quiz', () => {
  const result = buildPublishedCourseCurriculum(course, 'Docente');

  assert.equal(result.index.courseTitle, 'Curso docente');
  assert.equal(result.index.instructorLead, 'Docente');
  assert.equal(result.units[0].id, 'unit-a');
  assert.equal(result.topics[0].id, 'topic-a');
  assert.equal(result.topics[0].videoUrl, 'https://example.test/video');
  assert.equal('quizQuestions' in result.topics[0], false);
  assert.equal('correctAnswer' in result.topics[0], false);
});

test('rechaza enlaces temporales no publicables y temas sin identificadores estables', () => {
  assert.throws(
    () => buildPublishedCourseCurriculum({
      ...course,
      units: [{
        ...course.units[0],
        topics: [{ ...course.units[0].topics[0], videoUrl: 'blob:https://example.test/video' }],
      }],
    }),
    /URL HTTP o HTTPS válida/,
  );
  assert.throws(
    () => buildPublishedCourseCurriculum({
      ...course,
      units: [{
        ...course.units[0],
        topics: [course.units[0].topics[0], { ...course.units[0].topics[0] }],
      }],
    }),
    /identificadores repetidos/,
  );
});
