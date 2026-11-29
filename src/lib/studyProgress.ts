import { doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';

export interface StudyProgress {
  unlocked: string[];
  completed: string[];
  quizScores: Record<string, number>;
  practicesSubmitted: Record<string, boolean>;
  practicesText: Record<string, string>;
}

export interface StudyProgressChange {
  unlocked?: string[];
  completed?: string[];
  quiz?: { topicId: string; score: number };
  practice?: { topicId: string; text: string };
  completion?: { topicId: string; passingScore: number; nextTopicId?: string };
}

export function assertStudyProgressConfiguration(syncEnabled: boolean, verifiedEnrollmentsEnabled: boolean): void {
  if (syncEnabled && !verifiedEnrollmentsEnabled) {
    throw new Error('La sincronización del progreso requiere matrículas verificadas.');
  }
}

export function emptyStudyProgress(firstTopicId: string): StudyProgress {
  return {
    unlocked: [firstTopicId],
    completed: [],
    quizScores: {},
    practicesSubmitted: {},
    practicesText: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function recordOf<T>(value: unknown, isValue: (item: unknown) => item is T): value is Record<string, T> {
  return isRecord(value) && Object.values(value).every(isValue);
}

export function parseStudyProgress(value: unknown): StudyProgress {
  if (!isRecord(value) ||
      !stringList(value.unlocked) || !stringList(value.completed) ||
      !recordOf(value.quizScores, (item): item is number =>
        typeof item === 'number' && Number.isFinite(item) && item >= 0 && item <= 100) ||
      !recordOf(value.practicesSubmitted, (item): item is boolean => typeof item === 'boolean') ||
      !recordOf(value.practicesText, (item): item is string => typeof item === 'string')) {
    throw new Error('El progreso guardado tiene un formato inválido.');
  }
  return {
    unlocked: [...value.unlocked],
    completed: [...value.completed],
    quizScores: { ...value.quizScores },
    practicesSubmitted: { ...value.practicesSubmitted },
    practicesText: { ...value.practicesText },
  };
}

export function mergeStudyProgress(local: StudyProgress, remote: StudyProgress): StudyProgress {
  const practicesSubmitted = { ...local.practicesSubmitted, ...remote.practicesSubmitted };
  for (const [topicId, submitted] of Object.entries(local.practicesSubmitted)) {
    if (submitted) practicesSubmitted[topicId] = true;
  }
  return {
    unlocked: [...new Set([...remote.unlocked, ...local.unlocked])],
    completed: [...new Set([...remote.completed, ...local.completed])],
    quizScores: { ...local.quizScores, ...remote.quizScores },
    practicesSubmitted,
    practicesText: { ...local.practicesText, ...remote.practicesText },
  };
}

export async function saveStudyProgress(
  firestore: Firestore,
  studentUid: string,
  courseKey: string,
  local: StudyProgress,
  change: StudyProgressChange = {},
): Promise<StudyProgress> {
  const ref = doc(firestore, 'students', studentUid, 'study_progress', courseKey);
  return runTransaction(firestore, async transaction => {
    const snapshot = await transaction.get(ref);
    const progress = snapshot.exists()
      ? mergeStudyProgress(local, parseStudyProgress(snapshot.data()))
      : parseStudyProgress(local);
    progress.unlocked = [...new Set([...progress.unlocked, ...(change.unlocked || [])])];
    progress.completed = [...new Set([...progress.completed, ...(change.completed || [])])];
    if (change.quiz) progress.quizScores[change.quiz.topicId] = change.quiz.score;
    if (change.practice) {
      progress.practicesSubmitted[change.practice.topicId] = true;
      progress.practicesText[change.practice.topicId] = change.practice.text;
    }
    if (change.completion &&
        progress.quizScores[change.completion.topicId] >= change.completion.passingScore &&
        progress.practicesSubmitted[change.completion.topicId]) {
      progress.completed = [...new Set([...progress.completed, change.completion.topicId])];
      if (change.completion.nextTopicId) {
        progress.unlocked = [...new Set([...progress.unlocked, change.completion.nextTopicId])];
      }
    }
    const valid = parseStudyProgress(progress);
    transaction.set(ref, { ...valid, courseKey, updatedAt: serverTimestamp() });
    return valid;
  });
}
