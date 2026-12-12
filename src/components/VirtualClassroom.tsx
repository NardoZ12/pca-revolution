import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ArrowLeft, 
  Mic, 
  MicOff, 
  Video, 
  VideoOff, 
  Volume2, 
  Share2, 
  Radio, 
  CheckCircle2, 
  Clock, 
  BookOpen, 
  Send, 
  MessageSquare, 
  Sparkles, 
  UserCheck, 
  Play, 
  Pause, 
  Maximize2, 
  Users, 
  FileText, 
  Bot,
  HelpCircle,
  Award,
  CircleDot,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Lock,
  X
} from 'lucide-react';
import { Logo } from './Logo.tsx';
import { askTutorAI, ChatMessage } from '../lib/gemini.ts';
import { StudentProfile } from '../lib/firebase.ts';
import { 
  subscribeToClassroomSession, 
  sendClassroomChatMessage 
} from '../lib/syncService.ts';
import { LiveClassroomSession } from '../types/instructor.ts';
import { getAllCourses } from '../data/coursesData.ts';
import { 
  checkMediaPermissionsStatus, 
  requestExplicitHardwarePermissions, 
  MediaPermissionsStatus 
} from '../lib/webrtcHelper.ts';
import { Room, RoomEvent, Track } from 'livekit-client';
import { createLiveKitSession } from '../lib/livekitRoom.ts';
import { watchClassroomParticipants, type ClassroomParticipant } from '../lib/livekitParticipants.ts';
import { LiveKitVideo } from './LiveKitVideo.tsx';
import { RoomAudioStatus } from './RoomAudioStatus.tsx';

interface LessonTopic {
  id: string;
  title: string;
  duration: string;
  isCompleted: boolean;
  isCurrent?: boolean;
  videoUrl?: string;
  summary: string;
}

interface Unit {
  id: string;
  title: string;
  topics: LessonTopic[];
}

interface VirtualClassroomProps {
  courseTitle: string;
  student: StudentProfile;
  onBackToDashboard: () => void;
  onUpdateProgress?: (completedTopicId: string) => void;
}

export const VirtualClassroom: React.FC<VirtualClassroomProps> = ({
  courseTitle,
  student,
  onBackToDashboard,
  onUpdateProgress,
}) => {
  const [activeTab, setActiveTab] = useState<'temario' | 'chat' | 'tutor'>('temario');
  const [micActive, setMicActive] = useState(false);
  const [camActive, setCamActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [attendanceConfirmed, setAttendanceConfirmed] = useState(false);
  const [attendanceTimer, setAttendanceTimer] = useState('12:30');
  
  // Real-time synchronization state & WebRTC refs
  const [classroomSession, setClassroomSession] = useState<LiveClassroomSession | null>(null);
  const [classEnded, setClassEnded] = useState(false);
  const seenLiveCourseRef = useRef<string | null>(null);
  const liveKitRoomRef = useRef<Room | null>(null);
  const liveKitCourseRef = useRef<string | null>(null);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const [liveKitConnected, setLiveKitConnected] = useState(false);
  const [liveKitError, setLiveKitError] = useState<string | null>(null);
  const [liveKitRetry, setLiveKitRetry] = useState(0);
  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [localCameraTrack, setLocalCameraTrack] = useState<Track | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const handleVideoPlaybackError = useCallback(() => {
    setMediaError('No se pudo reproducir el video. Comprueba los permisos del navegador.');
  }, []);

  // Dynamic Course & Instructor resolution (Always real instructor, zero mock teacher names)
  const currentCourseObj = getAllCourses().find(c => 
    c.title.toLowerCase() === courseTitle.toLowerCase() || 
    c.id.toLowerCase() === courseTitle.toLowerCase()
  );
  const courseInstructor = currentCourseObj?.instructor || classroomSession?.teacherName || 'Prof. Nardo Zorrilla';

  // Chat state (Real-time synchronized, zero fake mock users)
  const [chatMessages, setChatMessages] = useState<Array<{ sender: string; text: string; time: string; isUser?: boolean }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);

  // Subscribe to real-time classroom session and synchronized chat
  useEffect(() => {
    let disposed = false;
    let sessionLive = false;
    let connectionRevision = 0;
    let retryCount = 0;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let stableConnectionTimeout: ReturnType<typeof setTimeout> | null = null;
    let stopWatching = () => {};
    const maxRetries = 3;
    const retryDelayMs = 2000;

    const clearRetryTimeout = () => {
      if (retryTimeout) {
        clearTimeout(retryTimeout);
        retryTimeout = null;
      }
    };

    const clearStableConnectionTimeout = () => {
      if (stableConnectionTimeout) {
        clearTimeout(stableConnectionTimeout);
        stableConnectionTimeout = null;
      }
    };

    const connectToLiveKit = async (revision: number) => {
      if (disposed || !sessionLive || revision !== connectionRevision || !currentCourseObj) return;

      try {
        const { room } = await createLiveKitSession({
          courseId: currentCourseObj.id,
          role: 'student',
        });
        if (disposed || !sessionLive || revision !== connectionRevision) {
          room.disconnect();
          return;
        }

        liveKitRoomRef.current = room;
        setLiveKitConnected(true);
        setLiveKitError(null);
        stopWatching = watchClassroomParticipants(room, setParticipants);
        stableConnectionTimeout = setTimeout(() => {
          retryCount = 0;
          stableConnectionTimeout = null;
        }, 30000);

        room.on(RoomEvent.Disconnected, () => {
          if (disposed || !sessionLive || revision !== connectionRevision ||
              liveKitRoomRef.current !== room) return;
          stopWatching();
          stopWatching = () => {};
          liveKitRoomRef.current = null;
          setParticipants([]);
          setLocalCameraTrack(null);
          setCamActive(false);
          setMicActive(false);
          setLiveKitConnected(false);
          setLiveKitError('Se perdió la conexión con el aula.');
          clearStableConnectionTimeout();

          if (retryCount < maxRetries) {
            const delay = retryDelayMs * 2 ** retryCount;
            retryCount += 1;
            retryTimeout = setTimeout(() => {
              retryTimeout = null;
              void connectToLiveKit(revision);
            }, delay);
          }
        });
      } catch (error) {
        if (disposed || !sessionLive || revision !== connectionRevision) return;
        console.warn('LiveKit student connection error:', error);
        setLiveKitConnected(false);
        setLiveKitError(error instanceof Error ? error.message : 'No se pudo conectar al aula.');

        if (retryCount < maxRetries) {
          const delay = retryDelayMs * 2 ** retryCount;
          retryCount += 1;
          retryTimeout = setTimeout(() => {
            retryTimeout = null;
            void connectToLiveKit(revision);
          }, delay);
        }
      }
    };

    const unsub = subscribeToClassroomSession((session) => {
      console.log(`📡 Classroom session update for course ${currentCourseObj?.id}:`, session);
      setClassroomSession(session);
      const matchesCourse = Boolean(session.isLive && currentCourseObj?.id &&
        session.courseId === currentCourseObj.id);
      sessionLive = matchesCourse;
      if (matchesCourse && currentCourseObj) {
        seenLiveCourseRef.current = currentCourseObj.id;
        setClassEnded(false);
      } else if (!session.isLive && currentCourseObj?.id &&
          session.courseId === currentCourseObj.id && seenLiveCourseRef.current === currentCourseObj.id) {
        seenLiveCourseRef.current = null;
        setClassEnded(true);
      }

      if (matchesCourse && currentCourseObj && liveKitCourseRef.current !== currentCourseObj.id) {
        const revision = ++connectionRevision;
        liveKitCourseRef.current = currentCourseObj.id;
        retryCount = 0;
        clearRetryTimeout();
        clearStableConnectionTimeout();
        setLiveKitError(null);
        void connectToLiveKit(revision);
      } else if (!matchesCourse) {
        connectionRevision++;
        clearRetryTimeout();
        clearStableConnectionTimeout();
        stopWatching();
        stopWatching = () => {};
        console.log('❌ Class ended, disconnecting LiveKit');
        liveKitRoomRef.current?.disconnect();
        liveKitRoomRef.current = null;
        liveKitCourseRef.current = null;
        setLiveKitConnected(false);
        setParticipants([]);
        setLocalCameraTrack(null);
        setCamActive(false);
        setMicActive(false);
        setLiveKitError(null);
        setChatMessages([]); // Clear chat when class ends
      }
      
      if (matchesCourse && session.chatMessages && session.chatMessages.length > 0) {
        setChatMessages(session.chatMessages.map(m => ({
          sender: m.sender + (m.role === 'teacher' ? ' (Docente)' : ' (Estudiante)'),
          text: m.text,
          time: m.time,
          isUser: m.senderUid === student.uid
        })));
      } else if (!matchesCourse) {
        setChatMessages([]); // Clear chat when session ends
      }
    }, currentCourseObj?.id, { emitInitial: false });

    return () => {
      disposed = true;
      sessionLive = false;
      connectionRevision++;
      clearRetryTimeout();
      clearStableConnectionTimeout();
      unsub();
      stopWatching();
      if (liveKitRoomRef.current) {
        liveKitRoomRef.current.disconnect();
        liveKitRoomRef.current = null;
      }
      liveKitCourseRef.current = null;
    };
  }, [student.displayName, student.uid, currentCourseObj?.id, liveKitRetry]);

  // Exit confirmation modal state (Requirement 13)
  const [showExitConfirmModal, setShowExitConfirmModal] = useState(false);
  // Auto-scroll chat to bottom when new messages arrive
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatMessages]);

  // AI Tutor state
  const [tutorMessages, setTutorMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'tutor',
      text: `¡Hola ${student.displayName}! Soy tu Tutor Inteligente de Punta Cana Academy. ¿Tienes alguna pregunta sobre el tema de hoy o sobre los ejercicios de la lección?`,
      timestamp: 'Ahora'
    }
  ]);
  const [tutorInput, setTutorInput] = useState('');
  const [isTutorLoading, setIsTutorLoading] = useState(false);

  // Synchronized syllabus units from course curriculum (Requirement 18)
  const [units, setUnits] = useState<Unit[]>(() => {

    if (currentCourseObj?.syllabus && currentCourseObj.syllabus.length > 0) {
      return currentCourseObj.syllabus.map((s, sIdx) => ({
        id: `u_${sIdx + 1}`,
        title: s.module,
        topics: s.topics.map((tName, tIdx) => ({
          id: `t_${sIdx + 1}_${tIdx + 1}`,
          title: tName,
          duration: '45 min',
          isCompleted: sIdx === 0 && tIdx === 0,
          isCurrent: sIdx === 0 && tIdx === 0,
          summary: `Módulo temático oficial: ${s.module} - Cátedra: ${tName}`
        }))
      }));
    }
    return [
      {
        id: 'u1',
        title: 'Unidad 1: Fundamentos & Metodología de Alto Impacto',
        topics: [
          {
            id: 't1_1',
            title: 'Tema 1.1: Introducción a la materia y objetivos profesionales',
            duration: '25 min',
            isCompleted: true,
            isCurrent: true,
            summary: 'Guía de inicio, estructura del curso y estándares requeridos.',
          },
          {
            id: 't1_2',
            title: 'Tema 1.2: Práctica interactiva y estudio de casos',
            duration: '45 min',
            isCompleted: false,
            summary: 'Simulación de roles y aplicación directa en clase.',
          }
        ]
      }
    ];
  });

  const [currentTopic, setCurrentTopic] = useState<LessonTopic>(units[0]?.topics[0] || {
    id: 't_init',
    title: 'Tema Inicial de la Cátedra',
    duration: '45 min',
    isCompleted: false,
    summary: 'Contenido interactivo'
  });

  // Calculate total progress
  const totalTopics = units.flatMap(u => u.topics).length;
  const completedTopics = units.flatMap(u => u.topics).filter(t => t.isCompleted).length;
  const progressPercent = Math.round((completedTopics / totalTopics) * 100);

  const toggleTopicCompletion = (topicId: string) => {
    setUnits(prev => prev.map(unit => ({
      ...unit,
      topics: unit.topics.map(t => {
        if (t.id === topicId) {
          const newState = !t.isCompleted;
          if (newState && onUpdateProgress) {
            onUpdateProgress(topicId);
          }
          return { ...t, isCompleted: newState };
        }
        return t;
      })
    })));
  };

  const [hardwareAccessDenied, setHardwareAccessDenied] = useState(false);
  const [showDiagnosticModal, setShowDiagnosticModal] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<MediaPermissionsStatus | null>(null);
  const [isRequestingPermissions, setIsRequestingPermissions] = useState(false);
  const [permissionErrorMsg, setPermissionErrorMsg] = useState<string | null>(null);

  const runDiagnosticCheck = async () => {
    const status = await checkMediaPermissionsStatus();
    setPermissionStatus(status);
    if (status.cameraPermission === 'denied' || status.microphonePermission === 'denied') {
      setHardwareAccessDenied(true);
    }
    return status;
  };

  const handleRequestNativePermissions = async () => {
    setIsRequestingPermissions(true);
    setPermissionErrorMsg(null);
    try {
      const res = await requestExplicitHardwarePermissions();
      if (res.granted && res.stream) {
        res.stream.getTracks().forEach(track => track.stop());
        setHardwareAccessDenied(false);
        setPermissionErrorMsg('Permisos concedidos. Usa los botones de cámara y micrófono para activarlos.');
        const updated = await checkMediaPermissionsStatus();
        setPermissionStatus(updated);
      } else {
        setHardwareAccessDenied(true);
        setPermissionErrorMsg(res.errorMessage || 'El navegador o el usuario bloqueó el acceso a la cámara o micrófono.');
        const updated = await checkMediaPermissionsStatus();
        setPermissionStatus(updated);
      }
    } catch (err: any) {
      setHardwareAccessDenied(true);
      setPermissionErrorMsg(err?.message || 'Error solicitando permisos nativos.');
    } finally {
      setIsRequestingPermissions(false);
    }
  };

  const toggleStudentCamera = async () => {
    const room = liveKitRoomRef.current;
    if (!room || !liveKitConnected) {
      setMediaError('Conéctate al aula antes de activar la cámara.');
      return;
    }
    try {
      const next = !camActive;
      await room.localParticipant.setCameraEnabled(next);
      setLocalCameraTrack(next ? room.localParticipant.getTrackPublication(Track.Source.Camera)?.track || null : null);
      setCamActive(next);
      setMediaError(null);
    } catch (error) {
      console.warn('No se pudo cambiar la cámara del estudiante:', error);
      setMediaError('No se pudo activar la cámara. Comprueba los permisos y el dispositivo.');
    }
  };

  const toggleStudentMic = async () => {
    const room = liveKitRoomRef.current;
    if (!room || !liveKitConnected) {
      setMediaError('Conéctate al aula antes de activar el micrófono.');
      return;
    }
    try {
      const next = !micActive;
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicActive(next);
      setMediaError(null);
    } catch (error) {
      console.warn('No se pudo cambiar el micrófono del estudiante:', error);
      setMediaError('No se pudo activar el micrófono. Comprueba los permisos y el dispositivo.');
    }
  };

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput.trim();
    try {
      await sendClassroomChatMessage({
        sender: student.displayName,
        role: 'student',
        text,
        courseId: currentCourseObj?.id
      });
      setChatInput(current => current === text ? '' : current);
      setChatError(null);
    } catch (error) {
      console.warn('No se pudo enviar el mensaje:', error);
      setChatError('No se pudo enviar el mensaje. Inténtalo de nuevo.');
    }
  };

  const handleAskTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutorInput.trim() || isTutorLoading) return;

    const userText = tutorInput.trim();
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'student',
      text: userText,
      timestamp: 'Justo ahora'
    };

    setTutorMessages(prev => [...prev, userMsg]);
    setTutorInput('');
    setIsTutorLoading(true);

    const response = await askTutorAI(
      userText,
      `${courseTitle} - ${currentTopic.title}`,
      tutorMessages
    );

    setTutorMessages(prev => [
      ...prev,
      {
        id: (Date.now() + 1).toString(),
        sender: 'tutor',
        text: response,
        timestamp: 'Justo ahora'
      }
    ]);
    setIsTutorLoading(false);
  };

  const confirmAttendance = () => {
    setAttendanceConfirmed(true);
    try {
      const storageKey = `pca_student_attendance_${student.uid || student.email}`;
      const existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const now = new Date();
      const newRecord = {
        id: `att_${Date.now()}`,
        date: now.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }),
        courseTitle: courseTitle,
        modality: 'Aula Virtual en Vivo',
        time: now.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
        status: 'Presente'
      };
      localStorage.setItem(storageKey, JSON.stringify([newRecord, ...existing]));
    } catch (error) {
      console.warn('No se pudo guardar la asistencia local:', error);
    }
  };

  const isThisCourseLive = Boolean(
    classroomSession?.isLive && currentCourseObj?.id &&
    classroomSession.courseId === currentCourseObj.id
  );
  const teacher = participants.find(participant => participant.identity.startsWith('teacher-'));
  const teacherVideo = teacher?.screen || teacher?.camera;

  if (!isThisCourseLive) {
    return (
      <div className="min-h-screen bg-[#020612] text-slate-100 flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
        <div className="max-w-md w-full bg-[#070e1c] border border-cyan-500/30 rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-cyan-950/80 border border-cyan-500/40 text-cyan-400 flex items-center justify-center mx-auto shadow-lg">
            <Radio className="w-8 h-8 animate-pulse text-amber-400" />
          </div>
          <div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-950/80 text-amber-300 border border-amber-500/40 inline-block mb-2">
              {classEnded ? 'Clase finalizada' : 'Clase Offline • Transmisión No Iniciada'}
            </span>
            <h2 className="text-xl font-black text-white">{classEnded ? 'El profesor ha finalizado la clase' : 'Aula Virtual en Espera'}</h2>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              {classEnded
                ? <>La clase en vivo de <strong className="text-cyan-300">"{courseTitle}"</strong> ha terminado.</>
                : <>El docente <strong className="text-white">{courseInstructor}</strong> aún no ha iniciado la transmisión en vivo para el curso <strong className="text-cyan-300">"{courseTitle}"</strong>.</>}
            </p>
            <p className="text-[11px] text-slate-400 mt-2">
              {classEnded ? 'Puedes volver a tu panel o esperar una nueva transmisión.' : 'Esta sala se activará automáticamente cuando el profesor comience la transmisión.'}
            </p>
          </div>

          <div className="pt-2 border-t border-slate-800 flex gap-2">
            <button
              onClick={onBackToDashboard}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-teal-400 text-slate-950 font-black text-xs shadow-md hover:scale-[1.01] transition-transform cursor-pointer flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a Mi Panel de Estudiante</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] min-h-0 overflow-hidden bg-[#040814] text-slate-200 flex flex-col">
      {/* Top Bar */}
      <header className="shrink-0 bg-[#070e1c] border-b border-slate-800/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-3 sm:gap-4 overflow-hidden">
          <button
            onClick={() => setShowExitConfirmModal(true)}
            title="Volver al Dashboard"
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Dashboard</span>
          </button>

          <img
            src="/assets/aistudio/logo_7f87d68b.png"
            alt="Punta Cana Academy"
            className="w-7 h-7 rounded-full object-cover border border-cyan-400/50 shadow-sm shrink-0"
          />

          <div className="truncate">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                En Vivo
              </span>
              <span className="text-[11px] font-bold text-cyan-400 hidden md:inline truncate">
                Punta Cana Academy • Aula Virtual
              </span>
            </div>
            <h1 className="text-sm sm:text-base font-black text-white truncate leading-tight">
              {courseTitle}
            </h1>
          </div>
        </div>

        {/* Right Actions: Live session status & Progress */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden lg:flex items-center gap-2 bg-slate-900/80 border border-slate-800 px-3 py-1.5 rounded-xl text-xs">
            <span className="text-slate-400">Progreso general:</span>
            <span className="font-bold text-cyan-400">{progressPercent}%</span>
            <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-950/70 border border-cyan-500/30 text-cyan-300 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="hidden sm:inline">Sesión Virtual Activa</span>
            <span className="sm:hidden">En Clase</span>
          </div>
        </div>
      </header>

      {/* Main Container: Video stage & Right Sidebar */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        
        {/* Left: Video & Meeting Stage */}
        <div className="flex-none max-h-[45%] lg:flex-1 lg:max-h-none lg:min-w-0 flex flex-col bg-[#020612] p-3 sm:p-5 overflow-y-auto">
          
          {/* Main Stage Video */}
          <div className="relative w-full shrink-0 aspect-video max-h-[30dvh] lg:max-h-[65vh] bg-[#070e1c] rounded-2xl border border-cyan-500/20 shadow-2xl overflow-hidden flex items-center justify-center group">
            
            {teacherVideo && liveKitConnected && (
              <LiveKitVideo track={teacherVideo} playing={isPlaying} onPlaybackError={handleVideoPlaybackError} className="w-full h-full object-contain" />
            )}

            {(!liveKitConnected || !teacherVideo) && (
              <div className="relative z-10 p-4 text-center text-sm text-slate-300 space-y-3">
                <p>{liveKitError || (liveKitConnected
                  ? 'Esperando el video del docente.'
                  : 'Conectando con la transmisión del docente...')}</p>
                {liveKitError && (
                  <button
                    type="button"
                    onClick={() => setLiveKitRetry(value => value + 1)}
                    className="text-cyan-400 font-bold underline"
                  >
                    Reintentar conexión
                  </button>
                )}
              </div>
            )}


            {/* Dark vignette */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />

            {/* Teacher Badge overlay */}
            <div className="absolute top-3 sm:top-4 left-3 sm:left-4 z-10 flex items-center gap-2 bg-slate-900/85 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/10 text-xs shadow-lg">
              <span className={`w-2.5 h-2.5 rounded-full ${classroomSession?.isLive ? 'bg-red-500 animate-ping' : 'bg-emerald-400'}`} />
              <span className="font-bold text-white tracking-wide">
                {courseInstructor}
              </span>
              <span className="text-[10px] text-cyan-300 font-semibold bg-cyan-950/80 border border-cyan-800/60 px-2 py-0.5 rounded">
                {classroomSession?.isLive ? 'EN VIVO AHORA' : 'Docente Titular'}
              </span>
            </div>

            {/* Screen overlay Controls on hover */}
            <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
              <button 
                onClick={() => setIsPlaying(!isPlaying)}
                className="w-8 h-8 rounded-lg bg-black/60 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Student WebRTC Presence & Video Bar (Real Data Only - Zero Stock Photos or Fake Attendees) */}
          <div className="mt-3 p-3 rounded-2xl bg-[#060c1c] border border-cyan-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              {camActive && localCameraTrack ? (
                <div className="relative w-28 h-20 rounded-xl overflow-hidden bg-slate-950 border-2 border-cyan-500/50 shadow-md shrink-0">
                  <LiveKitVideo track={localCameraTrack} muted className="w-full h-full object-cover scale-x-[-1]" />
                  <div className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-950/90 text-[9px] font-bold text-cyan-300 flex items-center gap-1">
                    {micActive ? <Mic className="w-2.5 h-2.5 text-emerald-400" /> : <MicOff className="w-2.5 h-2.5 text-slate-400" />}
                    <span>{student.displayName.split(' ')[0]}</span>
                  </div>
                  <span className="absolute top-1 right-1 px-1.5 py-0.2 rounded bg-emerald-950/90 text-[8px] font-bold text-emerald-300 border border-emerald-500/30">
                    Webcam
                  </span>
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                  <VideoOff className="w-5 h-5 text-slate-500" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-bold text-white truncate">
                    {student.displayName}
                  </p>
                  <span className="text-[10px] px-2 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 font-semibold">
                    {liveKitConnected ? 'Alumno Conectado' : 'Sin conexión'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {camActive 
                    ? 'Tu cámara WebRTC está transmitiendo en tiempo real a la sala.' 
                    : 'Cámara apagada. Haz clic en "Encender Cámara" para participar en vivo.'}
                </p>
              </div>
            </div>

            {mediaError && (
              <p role="alert" className="mt-3 text-xs text-amber-300">{mediaError}</p>
            )}
            {liveKitConnected && liveKitRoomRef.current && <RoomAudioStatus room={liveKitRoomRef.current} />}

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
              <button
                onClick={toggleStudentMic}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border ${
                  micActive 
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' 
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {micActive ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5 text-slate-400" />}
                <span>{micActive ? 'Micrófono Activo' : 'Silenciado'}</span>
              </button>

              <button
                onClick={toggleStudentCamera}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border ${
                  camActive 
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-md font-black' 
                    : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/30'
                }`}
              >
                {camActive ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                <span>{camActive ? 'Apagar Cámara' : 'Encender Cámara'}</span>
              </button>
            </div>
          </div>

          {/* Hardware Diagnostic Alert Banner (Requirement: feedback if hardware access denied) */}
          {hardwareAccessDenied && (
            <div className="mt-3 p-3 rounded-xl bg-gradient-to-r from-amber-950/70 via-slate-900 to-amber-950/70 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200 shadow-lg animate-fadeIn">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <p className="font-bold text-white">
                    Permiso de cámara física no detectado o bloqueado por el navegador
                  </p>
                  <p className="text-[11px] text-amber-300/80">
                    Revisa los permisos del navegador y vuelve a activar la cámara.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  runDiagnosticCheck();
                  setShowDiagnosticModal(true);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shrink-0 cursor-pointer shadow-md transition-all flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Desbloquear Cámara Real</span>
              </button>
            </div>
          )}

          {/* Bottom Video Meeting Controls Bar */}
          <div className="mt-4 bg-[#070e1c] border border-slate-800 rounded-2xl p-2.5 sm:p-3 flex items-center justify-between gap-2 shadow-xl flex-wrap">
            <div className="flex items-center gap-2">
              <button
                onClick={toggleStudentMic}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  micActive 
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' 
                    : 'bg-slate-800/80 text-slate-400 border-slate-700/80 hover:text-white'
                }`}
              >
                {micActive ? <Mic className="w-4 h-4 text-cyan-400" /> : <MicOff className="w-4 h-4" />}
                <span className="hidden sm:inline">{micActive ? 'Micrófono Activo' : 'Silenciado'}</span>
              </button>

              <button
                onClick={toggleStudentCamera}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  camActive 
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' 
                    : 'bg-slate-800/80 text-slate-400 border-slate-700/80 hover:text-white'
                }`}
              >
                {camActive ? <Video className="w-4 h-4 text-cyan-400" /> : <VideoOff className="w-4 h-4" />}
                <span className="hidden sm:inline">{camActive ? 'Cámara WebRTC Activa' : 'Cámara Apagada'}</span>
              </button>

              {/* Diagnostic Button */}
              <button
                onClick={() => {
                  runDiagnosticCheck();
                  setShowDiagnosticModal(true);
                }}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  hardwareAccessDenied
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 hover:bg-amber-500/30'
                    : 'bg-slate-800/80 text-cyan-300 border-cyan-500/30 hover:bg-slate-800'
                }`}
                title="Diagnosticar permisos y dispositivos WebRTC"
              >
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <span className="hidden md:inline">
                  {hardwareAccessDenied ? 'Permiso Bloqueado (Diagnosticar)' : 'Diagnóstico WebRTC'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button 
                onClick={() => setShowExitConfirmModal(true)}
                className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <span>Salir de la Clase</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Tabs for Temario, Chat, Tutor IA */}
        <aside className="w-full lg:w-96 bg-[#070e1c] border-t lg:border-t-0 lg:border-l border-slate-800/80 flex flex-col flex-1 lg:flex-none min-h-0">
          
          {/* Tab Selector Buttons */}
          <div className="grid grid-cols-3 border-b border-slate-800 p-2 gap-1 bg-slate-900/60">
            <button
              onClick={() => setActiveTab('temario')}
              className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'temario'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Temario</span>
            </button>

            <button
              onClick={() => setActiveTab('chat')}
              className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat Vivo</span>
            </button>

            <button
              onClick={() => setActiveTab('tutor')}
              className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'tutor'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-cyan-400" />
              <span>Tutor IA</span>
            </button>
          </div>

          {/* TAB 1: TEMARIO DIVIDIDO POR UNIDADES Y TEMAS */}
          {activeTab === 'temario' && (
            <div aria-label="Temario del curso" tabIndex={0} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-2">
                <span>Estructura Oficial del Programa</span>
                <span className="text-cyan-400 font-bold">{completedTopics} de {totalTopics} temas</span>
              </div>

              {units.map((unit, uIdx) => (
                <div key={unit.id} className="space-y-2">
                  <div className="text-xs font-black text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    {unit.title}
                  </div>

                  <div className="space-y-1.5">
                    {unit.topics.map((topic) => {
                      const isCurrent = topic.id === currentTopic.id;
                      return (
                        <div
                          key={topic.id}
                          onClick={() => setCurrentTopic(topic)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                            isCurrent
                              ? 'bg-cyan-500/15 border-cyan-500/50 shadow-md'
                              : 'bg-slate-900/50 border-slate-800/80 hover:bg-slate-800/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleTopicCompletion(topic.id);
                            }}
                            title={topic.isCompleted ? 'Completado' : 'Marcar como completado'}
                            className="mt-0.5 shrink-0 cursor-pointer"
                          >
                            <CheckCircle2 className={`w-4 h-4 ${topic.isCompleted ? 'text-cyan-400' : 'text-slate-600 hover:text-cyan-400'}`} />
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <p className={`text-xs font-bold leading-snug truncate ${isCurrent ? 'text-white' : 'text-slate-300'}`}>
                                {topic.title}
                              </p>
                              <span className="text-[10px] text-slate-400 shrink-0 flex items-center gap-0.5">
                                <Clock className="w-2.5 h-2.5" />
                                {topic.duration}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                              {topic.summary}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: LIVE CHAT */}
          {activeTab === 'chat' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div ref={chatContainerRef} aria-label="Mensajes del aula" tabIndex={0} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3 flex flex-col">
                {chatMessages.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-slate-400 text-xs">
                    Los mensajes aparecerán aquí cuando comience la clase
                  </div>
                ) : (
                  chatMessages.map((msg, i) => (
                    <div key={i} className={`shrink-0 p-2.5 rounded-xl text-xs space-y-0.5 ${msg.isUser ? 'bg-cyan-950/40 border border-cyan-500/30 ml-4' : 'bg-slate-900/70 border border-slate-800 mr-4'}`}>
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-bold text-cyan-300">{msg.sender}</span>
                        <span>{msg.time}</span>
                      </div>
                      <p className="text-slate-200">{msg.text}</p>
                    </div>
                  ))
                )}
              </div>

              {chatError && <p className="px-3 text-xs text-red-300">{chatError}</p>}
              <form onSubmit={handleSendChatMessage} className="p-3 border-t border-slate-800 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Escribe un mensaje en la clase..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="p-2 rounded-xl btn-gradient-cyan text-slate-950 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: TUTOR IA GEMINI */}
          {activeTab === 'tutor' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="p-3 bg-cyan-950/20 border-b border-cyan-500/20 text-xs flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  Pregunta cualquier duda sobre el tema <strong className="text-white">{currentTopic.title}</strong>
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3">
                {tutorMessages.map((msg) => (
                  <div 
                    key={msg.id} 
                    className={`p-3 rounded-2xl text-xs leading-relaxed ${
                      msg.sender === 'student' 
                        ? 'bg-cyan-500/20 text-white border border-cyan-500/30 ml-4' 
                        : 'bg-slate-900/90 text-slate-200 border border-slate-800 mr-2'
                    }`}
                  >
                    <div className="text-[10px] font-bold text-cyan-400 mb-1 flex items-center gap-1">
                      {msg.sender === 'student' ? 'Tú' : 'Tutor Inteligente PCA'}
                    </div>
                    <p>{msg.text}</p>
                  </div>
                ))}
                {isTutorLoading && (
                  <div className="flex items-center gap-2 text-xs text-cyan-400 p-2">
                    <div className="w-3 h-3 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                    <span>El tutor está formulando la explicación...</span>
                  </div>
                )}
              </div>

              <form onSubmit={handleAskTutor} className="p-3 border-t border-slate-800 flex gap-2">
                <input
                  type="text"
                  value={tutorInput}
                  onChange={(e) => setTutorInput(e.target.value)}
                  placeholder="Pregúntale al tutor sobre esta lección..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={isTutorLoading}
                  className="p-2 rounded-xl btn-gradient-cyan text-slate-950 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </aside>
      </div>

      {/* WebRTC Permissions & Hardware Diagnostic Modal */}
      {showDiagnosticModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-lg bg-[#040e1d] border border-cyan-500/40 rounded-2xl p-5 sm:p-6 text-white shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setShowDiagnosticModal(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              title="Cerrar diagnóstico"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  Diagnóstico de Permisos WebRTC
                </h3>
                <p className="text-xs text-slate-400">
                  Verificación de hardware, políticas de seguridad y acceso nativo.
                </p>
              </div>
            </div>

            {/* Status Checklist */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Estado de Transmisión:</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  camActive ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                }`}>
                  {camActive ? '✓ Cámara del dispositivo activa' : 'Cámara apagada'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Permiso de Cámara en Navegador:</span>
                <span className={`font-mono text-[11px] font-bold ${
                  permissionStatus?.cameraPermission === 'granted' ? 'text-emerald-400' : (permissionStatus?.cameraPermission === 'denied' ? 'text-red-400' : 'text-cyan-400')
                }`}>
                  {permissionStatus?.cameraPermission === 'granted' ? 'Permitido (Granted)' : (permissionStatus?.cameraPermission === 'denied' ? 'Bloqueado (Denied)' : 'Pendiente de solicitud')}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Permiso de Micrófono:</span>
                <span className={`font-mono text-[11px] font-bold ${
                  permissionStatus?.microphonePermission === 'granted' ? 'text-emerald-400' : (permissionStatus?.microphonePermission === 'denied' ? 'text-red-400' : 'text-cyan-400')
                }`}>
                  {permissionStatus?.microphonePermission === 'granted' ? 'Permitido (Granted)' : (permissionStatus?.microphonePermission === 'denied' ? 'Bloqueado (Denied)' : 'Pendiente de solicitud')}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800 pt-2">
                <span className="text-slate-300 font-medium">Hardware Detectado:</span>
                <span className="font-bold text-white">
                  {permissionStatus?.videoInputs || 0} cámara(s) · {permissionStatus?.audioInputs || 0} micrófono(s)
                </span>
              </div>
            </div>

            {/* Error Message if Denied */}
            {permissionErrorMsg && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-red-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{permissionErrorMsg}</span>
              </div>
            )}

            {/* Interactive Native Permission Trigger Button */}
            <button
              onClick={handleRequestNativePermissions}
              disabled={isRequestingPermissions}
              className="w-full btn-gradient-cyan text-slate-950 py-3 rounded-xl text-xs sm:text-sm font-black shadow-lg hover:scale-[1.01] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isRequestingPermissions ? (
                <span className="inline-block w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Solicitar Permisos al Navegador Ahora</span>
                </>
              )}
            </button>

            {/* Visual Guide to Unblock in Chrome/Edge/Safari */}
            <div className="p-3.5 rounded-xl bg-[#030914] border border-cyan-500/20 text-xs text-slate-300 space-y-2">
              <p className="font-bold text-white flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-cyan-400" />
                <span>¿Cómo activar si Google Chrome no muestra el aviso?</span>
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-400 pl-1 leading-relaxed">
                <li>Haz clic en el ícono de <strong>Ajustes del Sitio / Candado</strong> a la izquierda de la URL en la barra de direcciones de tu navegador.</li>
                <li>Busca los permisos de <strong>Cámara</strong> y <strong>Micrófono</strong> y cámbialos a <strong>"Permitir" (Allow)</strong>.</li>
                <li>Presiona el botón celeste de arriba <em>"Solicitar Permisos al Navegador Ahora"</em> para encender tu cámara inmediatamente.</li>
              </ol>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-slate-500">
                Punta Cana Academy · WebRTC HD Engine
              </span>
              <button
                onClick={() => setShowDiagnosticModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition-colors cursor-pointer"
              >
                Continuar con Clase
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMACIÓN PARA SALIR DE LA SECCIÓN (Requirement 13) */}
      {showExitConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-sm bg-[#040e1d] border border-cyan-500/40 rounded-2xl p-6 shadow-2xl text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-lg">
              <AlertCircle className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider">
                ¿ESTÁS SEGURO QUE DESEAS SALIR DE LA SECCIÓN?
              </h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Podrás volver a ingresar en cualquier momento mientras la cátedra continúe activa en el campus.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowExitConfirmModal(false)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirmModal(false);
                  onBackToDashboard();
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white text-xs font-black shadow-lg shadow-rose-500/20 transition-all cursor-pointer"
              >
                Aceptar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
