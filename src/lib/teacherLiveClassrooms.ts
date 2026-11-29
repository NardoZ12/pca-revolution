export interface ActiveTeacherClassroom {
  courseId: string;
  courseTitle: string;
}

export async function findActiveTeacherClassrooms(
  courseIds: string[],
  read: (courseId: string) => Promise<Record<string, unknown> | null>,
): Promise<ActiveTeacherClassroom[]> {
  const sessions = await Promise.all([...new Set(courseIds)].map(async courseId => {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(courseId)) {
      throw new Error('No se pudo verificar un curso con identificador inválido.');
    }
    const data = await read(courseId);
    if (!data) return null;
    if (data.courseId !== courseId || typeof data.isLive !== 'boolean') {
      throw new Error('No se pudo verificar el estado de una clase. Contacta con la academia.');
    }
    if (!data.isLive) return null;
    if (typeof data.courseTitle !== 'string' || !data.courseTitle.trim()) {
      throw new Error('La clase activa no tiene un título válido. Contacta con la academia.');
    }
    return { courseId, courseTitle: data.courseTitle };
  }));
  return sessions.filter((session): session is ActiveTeacherClassroom => session !== null);
}
