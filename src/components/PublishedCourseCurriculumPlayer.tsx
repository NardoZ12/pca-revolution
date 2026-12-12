import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, BookOpen, CheckCircle2, ExternalLink, FileText, LoaderCircle } from 'lucide-react';
import type { StudentProfile } from '../lib/firebase.ts';
import {
  watchPublishedCourseCurriculum,
  type PublishedCourseCurriculum,
  type PublishedCourseTopic,
} from '../lib/publishedCourseCurriculum.ts';

interface PublishedCourseCurriculumPlayerProps {
  courseId: string;
  courseTitle: string;
  student: StudentProfile;
  onBackToDashboard: () => void;
}

function isSafeLink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function readReviewedTopics(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : [];
  } catch {
    return [];
  }
}

export const PublishedCourseCurriculumPlayer: React.FC<PublishedCourseCurriculumPlayerProps> = ({
  courseId,
  courseTitle,
  student,
  onBackToDashboard,
}) => {
  const progressKey = `pca_curriculum_progress_${student.uid}_${courseId}`;
  const [curriculum, setCurriculum] = useState<PublishedCourseCurriculum | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [reviewedTopics, setReviewedTopics] = useState<string[]>(() => readReviewedTopics(progressKey));
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setReviewedTopics(readReviewedTopics(progressKey));
  }, [progressKey]);

  useEffect(() => {
    setLoadState('loading');
    setLoadError('');
    return watchPublishedCourseCurriculum(courseId, value => {
      setCurriculum(value);
      setLoadState(value ? 'ready' : 'missing');
    }, error => {
      console.warn('No se pudo cargar el temario publicado:', error);
      setLoadError(error.message);
      setLoadState('error');
    });
  }, [courseId]);

  const units = useMemo(() => curriculum?.units.map(unit => ({
    ...unit,
    topics: curriculum.topics.filter(topic => topic.unitId === unit.id),
  })) || [], [curriculum]);
  const activeTopic = curriculum?.topics.find(topic => topic.id === selectedTopicId) ||
    units.flatMap(unit => unit.topics)[0];

  useEffect(() => {
    if (activeTopic && activeTopic.id !== selectedTopicId) setSelectedTopicId(activeTopic.id);
  }, [activeTopic, selectedTopicId]);

  const markReviewed = (topic: PublishedCourseTopic) => {
    const updated = reviewedTopics.includes(topic.id) ? reviewedTopics : [...reviewedTopics, topic.id];
    try {
      localStorage.setItem(progressKey, JSON.stringify({
        unlocked: updated,
        completed: updated,
        lastUpdated: new Date().toISOString(),
      }));
      setReviewedTopics(updated);
      setSaveError('');
    } catch (error) {
      console.warn('No se pudo guardar el avance local del curso:', error);
      setSaveError('No se pudo guardar este avance en el navegador.');
    }
  };

  if (loadState === 'loading') {
    return (
      <div className="min-h-screen bg-[#030712] text-slate-200 flex items-center justify-center gap-3">
        <LoaderCircle className="w-5 h-5 animate-spin text-cyan-400" />
        <span className="text-sm">Cargando el temario publicado...</span>
      </div>
    );
  }

  if (loadState === 'error' || loadState === 'missing' || !curriculum) {
    const message = loadState === 'missing'
      ? 'El docente todavía no ha publicado el temario para este curso.'
      : loadError || 'No se pudo cargar el temario. Comprueba tu conexión e inténtalo de nuevo.';
    return (
      <main className="min-h-screen bg-[#030712] text-slate-200 p-6">
        <button onClick={onBackToDashboard} className="inline-flex items-center gap-2 text-sm text-cyan-300">
          <ArrowLeft className="w-4 h-4" /> Volver al dashboard
        </button>
        <div className="max-w-2xl mx-auto mt-20 rounded-2xl border border-slate-800 bg-slate-950 p-6">
          <AlertCircle className="w-6 h-6 text-amber-300 mb-3" />
          <h1 className="text-xl font-bold">{courseTitle}</h1>
          <p className="mt-2 text-sm text-slate-400">{message}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#030712] text-slate-200">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#050b18]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <button onClick={onBackToDashboard} className="inline-flex items-center gap-2 text-sm text-cyan-300">
            <ArrowLeft className="w-4 h-4" /> Volver
          </button>
          <span className="text-xs font-semibold text-slate-400">Aula del estudiante</span>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-5 p-4 sm:p-6 lg:grid-cols-[320px_1fr]">
        <aside className="rounded-2xl border border-slate-800 bg-[#050b18] p-4">
          <div className="mb-4 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2 text-cyan-300">
              <BookOpen className="w-4 h-4" />
              <span className="text-xs font-bold uppercase">Curso publicado</span>
            </div>
            <h1 className="mt-2 text-lg font-black text-white">{curriculum.courseTitle || courseTitle}</h1>
            <p className="mt-1 text-xs text-slate-400">{curriculum.instructorLead}</p>
          </div>
          <div className="space-y-4">
            {units.map(unit => (
              <section key={unit.id}>
                <h2 className="mb-2 text-sm font-bold text-white">{unit.title}</h2>
                <div className="space-y-1">
                  {unit.topics.map(topic => (
                    <button
                      key={topic.id}
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                        activeTopic?.id === topic.id ? 'bg-cyan-950 text-cyan-200' : 'text-slate-400 hover:bg-slate-900'
                      }`}
                    >
                      {reviewedTopics.includes(topic.id)
                        ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        : <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-600" />}
                      <span>{topic.title}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </aside>

        <section className="min-h-[65vh] rounded-2xl border border-slate-800 bg-[#050b18] p-5 sm:p-7">
          {activeTopic ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-cyan-300">
                  {activeTopic.durationMinutes > 0 ? `${activeTopic.durationMinutes} minutos` : 'Lección'}
                </p>
                <h2 className="mt-2 text-2xl font-black text-white">{activeTopic.title}</h2>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ['Video', activeTopic.videoUrl],
                  ['Diapositivas', activeTopic.slidesUrl],
                  ['Guía PDF', activeTopic.pdfUrl],
                ].map(([label, url]) => (
                  url && isSafeLink(url) ? (
                    <a
                      key={label}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm text-cyan-200 hover:border-cyan-500/50"
                    >
                      <span className="flex items-center gap-2">
                        {label === 'Video' ? <BookOpen className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                        {label}{label === 'Diapositivas' && activeTopic.slidesCount > 0 ? ` (${activeTopic.slidesCount})` : ''}
                      </span>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : null
                ))}
              </div>

              {activeTopic.hasQuiz && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-sm text-amber-100">
                  La evaluación de esta lección todavía no está disponible en el aula. No publicamos claves de respuestas desde el navegador.
                </div>
              )}
              {activeTopic.hasPractice && (
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <h3 className="font-bold text-white">Práctica del docente</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">
                    {activeTopic.practiceInstructions || 'El docente aún no ha agregado instrucciones para esta práctica.'}
                  </p>
                  {activeTopic.practiceRubric && (
                    <p className="mt-3 whitespace-pre-wrap text-xs text-slate-400">
                      Rúbrica: {activeTopic.practiceRubric}
                    </p>
                  )}
                </div>
              )}

              {saveError && <p role="alert" className="text-sm text-rose-300">{saveError}</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                <p className="text-xs text-slate-500">
                  Este avance solo registra que revisaste el material; no es una calificación oficial.
                </p>
                <button
                  onClick={() => markReviewed(activeTopic)}
                  disabled={reviewedTopics.includes(activeTopic.id)}
                  className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:cursor-default disabled:bg-emerald-500/20 disabled:text-emerald-300"
                >
                  {reviewedTopics.includes(activeTopic.id) ? 'Material revisado' : 'Marcar material revisado'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">El docente aún no ha agregado lecciones a este temario.</p>
          )}
        </section>
      </div>
    </main>
  );
};
