import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getVerifiedClassroomCourseIds, hasEnrolledClassroom, watchEnrolledClassrooms } from '../src/lib/enrolledClassrooms.ts';

test('solo vigila cursos que también tienen acceso verificado', () => {
  const listed = [{ id: 'course-a' }, { id: 'course-b' }];
  assert.deepEqual(getVerifiedClassroomCourseIds(listed, ['course-a', 'course-c']), ['course-a']);
  assert.deepEqual(getVerifiedClassroomCourseIds(listed, []), []);
});

test('el aula requiere una matrícula vigente y un curso identificado sin ambigüedad', () => {
  const catalog = [{ id: 'course-a', title: 'Curso A' }, { id: 'course-b', title: 'Curso B' }];
  assert.equal(hasEnrolledClassroom('Curso A', ['course-a'], catalog), true);
  assert.equal(hasEnrolledClassroom('course-a', [], catalog), false);
  assert.equal(hasEnrolledClassroom('unknown', ['course-a'], catalog), false);
  assert.equal(hasEnrolledClassroom('Curso A', ['course-a'], [...catalog, { id: 'other', title: 'Curso A' }]), false);
});

test('vigila todos los cursos y notifica una vez por cada inicio real', () => {
  const callbacks = new Map();
  const stopped = [];
  const changes = [];
  const starts = [];
  const ends = [];
  const stop = watchEnrolledClassrooms(
    ['course-a', 'course-b', 'course-a'],
    (callback, courseId) => {
      callbacks.set(courseId, callback);
      return () => stopped.push(courseId);
    },
    (courseId, session) => changes.push([courseId, session.isLive]),
    session => starts.push(session.courseId),
    session => ends.push(session.courseId),
  );
  assert.equal(callbacks.size, 2);
  callbacks.get('course-a')({ courseId: 'course-a', isLive: false });
  callbacks.get('course-b')({ courseId: 'course-a', isLive: true });
  callbacks.get('course-b')({ courseId: 'course-b', isLive: true });
  callbacks.get('course-b')({ courseId: 'course-b', isLive: true });
  callbacks.get('course-a')({ courseId: 'course-a', isLive: true });
  callbacks.get('course-b')({ courseId: 'course-b', isLive: false });
  callbacks.get('course-b')({ courseId: 'course-b', isLive: true });
  assert.deepEqual(starts, ['course-b', 'course-a', 'course-b']);
  assert.deepEqual(ends, ['course-b']);
  assert.equal(changes.length, 6);
  stop();
  callbacks.get('course-a')({ courseId: 'course-a', isLive: true });
  assert.equal(changes.length, 6);
  assert.deepEqual(stopped, ['course-a', 'course-b']);
});
