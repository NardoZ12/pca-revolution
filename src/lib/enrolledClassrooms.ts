import type { LiveClassroomSession } from '../types/instructor';

type ClassroomSubscribe = (
  callback: (session: LiveClassroomSession) => void,
  courseId: string,
) => () => void;

export function hasEnrolledClassroom(
  reference: string,
  courseIds: string[],
  catalog: Array<{ id: string; title: string }>,
): boolean {
  const key = reference.toLowerCase();
  const matches = catalog.filter(course => course.id.toLowerCase() === key || course.title.toLowerCase() === key);
  return matches.length === 1 && courseIds.includes(matches[0].id);
}

export function watchEnrolledClassrooms(
  courseIds: string[],
  subscribe: ClassroomSubscribe,
  onSession: (courseId: string, session: LiveClassroomSession) => void,
  onStarted: (session: LiveClassroomSession) => void,
): () => void {
  let active = true;
  const unsubscribe: Array<() => void> = [];
  try {
    for (const courseId of new Set(courseIds)) {
      let wasLive = false;
      unsubscribe.push(subscribe(session => {
        if (!active || session.courseId !== courseId) return;
        onSession(courseId, session);
        if (session.isLive && !wasLive) onStarted(session);
        wasLive = session.isLive;
      }, courseId));
    }
  } catch (error) {
    active = false;
    unsubscribe.forEach(stop => stop());
    throw error;
  }
  return () => {
    active = false;
    unsubscribe.forEach(stop => stop());
  };
}
