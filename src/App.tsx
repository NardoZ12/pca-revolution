/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HeroSection } from './components/HeroSection.tsx';
import { PricingView } from './components/PricingView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CoursesSection } from './components/CoursesSection.tsx';
import { CourseDetailPage } from './components/CourseDetailPage.tsx';
import { CoursesCatalogPage } from './components/CoursesCatalogPage.tsx';
import { ContactPage } from './components/ContactPage.tsx';
import { AboutPage } from './components/AboutPage.tsx';
import { 
  PrivacyPolicyPage, 
  TermsOfServicePage, 
  CareersPage, 
  HelpCenterPage 
} from './components/LegalAndSupportPages.tsx';
import { Footer } from './components/Footer.tsx';
import { GoogleReviewsSection } from './components/GoogleReviewsSection.tsx';
import { ServicesFeaturesSection } from './components/ServicesFeaturesSection.tsx';
import { FAQPage } from './components/FAQPage.tsx';
import { PaymentGatewayModal } from './components/PaymentGatewayModal.tsx';
import { StudentDashboard } from './components/StudentDashboard.tsx';
import { VirtualClassroom } from './components/VirtualClassroom.tsx';
import { CourseCurriculumPlayer } from './components/CourseCurriculumPlayer.tsx';
import { LoadingScreen } from './components/LoadingScreen.tsx';
import { Course, COURSES_LIST, getAllCourses, useCourseCatalog } from './data/coursesData.ts';
import { StudentProfile, auth, fbSignOut, onAuthStateChanged, getStudentProfile, getInstructorProfileFromFirestore } from './lib/firebase.ts';
import { subscribeToVerifiedCourseAccess } from './lib/verifiedCourseAccess.ts';
import { Layers, GraduationCap, CreditCard, LogIn, ChevronDown } from 'lucide-react';
import { TeacherLandingPage } from './components/teacher/TeacherLandingPage.tsx';
import { TeacherDashboard } from './components/teacher/TeacherDashboard.tsx';
import { TeacherAuthModal } from './components/teacher/TeacherAuthModal.tsx';
import { InstructorProfile } from './types/instructor.ts';
import { getStoredInstructor } from './data/instructorData.ts';
import { hasEnrolledClassroom } from './lib/enrolledClassrooms.ts';

type ActivePage = 'home' | 'courses' | 'about' | 'contact' | 'faq' | 'privacy' | 'terms' | 'careers' | 'help' | 'dashboard' | 'classroom' | 'curriculum';

const verifiedEnrollmentsEnabled = true;

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const { courses: catalogCourses } = useCourseCatalog();
  const [currentPage, setCurrentPage] = useState<ActivePage>('home');
  const [showPricing, setShowPricing] = useState(false);
  const [activeStudent, setActiveStudent] = useState<StudentProfile | null>(null);
  const [studentSessionStatus, setStudentSessionStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [verifiedEnrollments, setVerifiedEnrollments] = useState<{
    uid: string;
    status: 'loading' | 'ready' | 'error';
    courseIds: string[];
  } | null>(null);
  const studentAuthRevision = useRef(0);
  
  const [paymentGatewayState, setPaymentGatewayState] = useState<{
    isOpen: boolean;
    target?: string | null;
  }>({ isOpen: false, target: null });

  const [authModalState, setAuthModalState] = useState<{
    isOpen: boolean;
    mode: 'signin' | 'signup';
    target?: string | null;
    initialEmail?: string;
  }>({ isOpen: false, mode: 'signin', target: null, initialEmail: '' });

  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [activeClassroomCourse, setActiveClassroomCourse] = useState<string>('Inglés Bilingüe & Inmersión para Hotelería y Negocios');
  const [activeCurriculumCourseId, setActiveCurriculumCourseId] = useState<string | undefined>(undefined);
  const [activeCurriculumCourseTitle, setActiveCurriculumCourseTitle] = useState<string | undefined>(undefined);

  // Teacher / Instructors Hub State
  const [portalMode, setPortalMode] = useState<'student' | 'instructor'>(() => {
    return (localStorage.getItem('pca_portal_mode') as 'student' | 'instructor') || 'student';
  });
  const [activeInstructor, setActiveInstructor] = useState<InstructorProfile | null>(null);
  const [teacherView, setTeacherView] = useState<'landing' | 'dashboard'>('landing');
  const [teacherAuthModalState, setTeacherAuthModalState] = useState<{
    isOpen: boolean;
    mode: 'signin' | 'signup';
  }>({ isOpen: false, mode: 'signup' });

  useEffect(() => {
    if (!selectedCourse) return;
    const latestCourse = catalogCourses.find(course => course.id === selectedCourse.id);
    if (!latestCourse) {
      setSelectedCourse(null);
      return;
    }
    if (latestCourse !== selectedCourse) setSelectedCourse(latestCourse);
  }, [catalogCourses, selectedCourse]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const currentRequest = ++studentAuthRevision.current;
      setActiveStudent(null);
      setVerifiedEnrollments(null);
      if (!user) {
        setStudentSessionStatus('ready');
        return;
      }

      if (!user.emailVerified) {
        setStudentSessionStatus('ready');
        return;
      }

      setStudentSessionStatus('loading');
      getStudentProfile(user.uid).then((profile) => {
        if (!active || currentRequest !== studentAuthRevision.current) return;
        if (profile && (profile.uid !== user.uid || profile.role !== 'student' ||
            profile.email?.trim().toLowerCase() !== user.email?.trim().toLowerCase() ||
            (!verifiedEnrollmentsEnabled && !Array.isArray(profile.enrolledCourses)))) {
          throw new Error('El perfil de estudiante no coincide con la cuenta autenticada.');
        }
        setActiveStudent((current) => current?.uid === user.uid ? current : profile);
        setStudentSessionStatus('ready');
      }).catch((error) => {
        if (!active || currentRequest !== studentAuthRevision.current) return;
        console.warn('No se pudo restaurar la sesión del estudiante:', error);
        setStudentSessionStatus('error');
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const uid = activeStudent?.uid;
    if (!uid) return;
    let active = true;
    setVerifiedEnrollments({ uid, status: 'loading', courseIds: [] });
    try {
      const unsubscribe = subscribeToVerifiedCourseAccess(uid, courseIds => {
        if (active) setVerifiedEnrollments({ uid, status: 'ready', courseIds });
      }, error => {
        console.warn('No se pudieron verificar las matrículas:', error);
        if (active) setVerifiedEnrollments({ uid, status: 'error', courseIds: [] });
      });
      return () => {
        active = false;
        unsubscribe();
      };
    } catch (error) {
      console.warn('No se pudieron verificar las matrículas:', error);
      setVerifiedEnrollments({ uid, status: 'error', courseIds: [] });
      return () => { active = false; };
    }
  }, [activeStudent?.uid]);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const currentRequest = ++requestId;
      setActiveInstructor(null);
      if (!user?.email) return;
      const email = user.email;

      const restoreInstructor = async () => {
        try {
          const saved = localStorage.getItem('pca_active_instructor');
          if (!saved) return;
          const instructor: InstructorProfile = JSON.parse(saved);
          if (instructor.uid !== user.uid ||
              instructor.email?.trim().toLowerCase() !== email.trim().toLowerCase()) return;

          const profile = await getInstructorProfileFromFirestore(email);
          if (active && currentRequest === requestId && profile?.uid === user.uid && profile.isVerified) {
            setActiveInstructor(instructor);
          }
        } catch (error) {
          console.warn('No se pudo restaurar la sesión docente:', error);
        }
      };
      void restoreInstructor();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const pageToPathMap: Record<ActivePage, string> = {
    home: '/',
    courses: '/cursos',
    about: '/nosotros',
    contact: '/contacto',
    faq: '/faq',
    privacy: '/privacidad',
    terms: '/terminos',
    careers: '/empleos',
    help: '/ayuda',
    dashboard: '/dashboard/estudiante',
    classroom: '/aula',
    curriculum: '/reproductor'
  };

  useEffect(() => {
    const path = location.pathname.toLowerCase();

    if (
      path === '/instructor-hub' ||
      path === '/profesores' ||
      path === '/profesor' ||
      path === '/teacher' ||
      path === '/instructores'
    ) {
      setPortalMode('instructor');
      setTeacherView('landing');
      setSelectedCourse(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (path === '/dashboard/profesor') {
      setPortalMode('instructor');
      setTeacherView(activeInstructor ? 'dashboard' : 'landing');
      setSelectedCourse(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setPortalMode('student');

    if (path.startsWith('/cursos/')) {
      const courseId = decodeURIComponent(path.split('/')[2] || '');
      const course = getAllCourses().find((item) => item.id === courseId || item.slug === courseId);
      setSelectedCourse(course || null);
      setCurrentPage('courses');
    } else if (path === '/cursos' || path === '/courses') {
      setSelectedCourse(null);
      setCurrentPage('courses');
    } else if (
      path === '/dashboard/estudiante' ||
      path === '/estudiantes' ||
      path === '/student' ||
      path === '/dashboard'
    ) {
      setSelectedCourse(null);
      setCurrentPage('dashboard');
    } else if (path.startsWith('/aula') || path === '/classroom') {
      setSelectedCourse(null);
      setCurrentPage('classroom');
    } else if (path.startsWith('/reproductor') || path === '/curriculum') {
      setSelectedCourse(null);
      setCurrentPage('curriculum');
    } else if (path === '/nosotros' || path === '/about') {
      setSelectedCourse(null);
      setCurrentPage('about');
    } else if (path === '/contacto' || path === '/contact') {
      setSelectedCourse(null);
      setCurrentPage('contact');
    } else if (path === '/faq') {
      setSelectedCourse(null);
      setCurrentPage('faq');
    } else if (path === '/privacidad' || path === '/privacy') {
      setSelectedCourse(null);
      setCurrentPage('privacy');
    } else if (path === '/terminos' || path === '/terms') {
      setSelectedCourse(null);
      setCurrentPage('terms');
    } else if (path === '/empleos' || path === '/careers') {
      setSelectedCourse(null);
      setCurrentPage('careers');
    } else if (path === '/ayuda' || path === '/help') {
      setSelectedCourse(null);
      setCurrentPage('help');
    } else if (path === '/precios' || path === '/pricing') {
      setSelectedCourse(null);
      setShowPricing(true);
      setCurrentPage('home');
    } else {
      setSelectedCourse(null);
      setCurrentPage('home');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname, activeInstructor]);

  useEffect(() => {
    const path = location.pathname.toLowerCase();
    if (!path.startsWith('/cursos/')) return;
    const courseId = decodeURIComponent(path.split('/')[2] || '');
    setSelectedCourse(catalogCourses.find(course => course.id === courseId || course.slug === courseId) || null);
  }, [location.pathname, catalogCourses]);

  const navigateTo = (page: ActivePage, updateHistory = true) => {
    setSelectedCourse(null);
    setCurrentPage(page);
    setPortalMode('student');
    if (updateHistory && typeof window !== 'undefined') {
      const path = pageToPathMap[page] || '/';
      navigate(path);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPaymentGateway = (targetItem?: string | null) => {
    setPaymentGatewayState({ isOpen: true, target: targetItem || null });
  };

  const openSignUpModal = (targetItem?: string | null, email?: string) => {
    setAuthModalState({
      isOpen: true,
      mode: 'signup',
      target: targetItem || 'Prueba 12 Días',
      initialEmail: email || '',
    });
  };

  const openLoginModal = () => {
    setAuthModalState({
      isOpen: true,
      mode: 'signin',
      target: null,
      initialEmail: '',
    });
  };

  const handleStudentAuthSuccess = (student: StudentProfile) => {
    if (auth.currentUser?.uid !== student.uid) {
      console.warn('La sesión de Firebase no coincide con el perfil del estudiante.');
      alert('No se pudo verificar tu sesión. Inicia sesión de nuevo.');
      return;
    }
    studentAuthRevision.current++;
    setActiveStudent(student);
    setStudentSessionStatus('ready');
    setPaymentGatewayState({ isOpen: false, target: null });
    setAuthModalState({ isOpen: false, mode: 'signin', target: null });
    setShowPricing(false);
    setSelectedCourse(null);
    navigateTo('dashboard');
  };

  const handleEnterClassroom = (courseTitle: string) => {
    setActiveClassroomCourse(courseTitle);
    setCurrentPage('classroom');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await fbSignOut(auth);
    } catch (error) {
      console.warn('No se pudo cerrar la sesión de Firebase:', error);
      alert('No se pudo cerrar la sesión. Comprueba tu conexión e inténtalo de nuevo.');
      return;
    }
    localStorage.removeItem('pca_active_student');
    setActiveStudent(null);
    navigateTo('home');
  };

  const handleSwitchToInstructorPortal = (updateHistory = true) => {
    setPortalMode('instructor');
    if (updateHistory) {
      navigate('/instructor-hub');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSwitchToStudentPortal = (updateHistory = true) => {
    setPortalMode('student');
    if (updateHistory) {
      navigate('/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTeacherAuthSuccess = (instructorProfile: InstructorProfile) => {
    setActiveInstructor(instructorProfile);
    setTeacherView('dashboard');
    setTeacherAuthModalState({ isOpen: false, mode: 'signin' });
    navigate('/dashboard/profesor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTeacherLogout = async () => {
    try {
      await fbSignOut(auth);
    } catch (error) {
      console.warn('No se pudo cerrar la sesión docente de Firebase:', error);
      alert('No se pudo cerrar la sesión. Comprueba tu conexión e inténtalo de nuevo.');
      return;
    }
    localStorage.removeItem('pca_active_instructor');
    setActiveInstructor(null);
    setTeacherView('landing');
    navigate('/instructor-hub');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handleCustomOpenLogin = () => openLoginModal();
    window.addEventListener('open-login-modal', handleCustomOpenLogin);
    return () => window.removeEventListener('open-login-modal', handleCustomOpenLogin);
  }, []);


  // 0. TEACHER PORTAL / INSTRUCTORS HUB (Dedicated experience for teachers and creators)
  if (portalMode === 'instructor') {
    if (teacherView === 'dashboard' && activeInstructor) {
      return (
        <>
          <TeacherDashboard
            instructor={activeInstructor}
            onLogout={handleTeacherLogout}
            onBackToHome={() => {
              handleSwitchToStudentPortal();
            }}
            onSwitchToStudentPortal={handleSwitchToStudentPortal}
          />
          <TeacherAuthModal
            isOpen={teacherAuthModalState.isOpen}
            initialMode={teacherAuthModalState.mode}
            onClose={() => setTeacherAuthModalState({ isOpen: false, mode: 'signup' })}
            onSuccess={handleTeacherAuthSuccess}
          />
        </>
      );
    }

    return (
      <>
        <TeacherLandingPage
          activeInstructor={activeInstructor}
          onOpenRegister={() => setTeacherAuthModalState({ isOpen: true, mode: 'signup' })}
          onOpenLogin={() => setTeacherAuthModalState({ isOpen: true, mode: 'signin' })}
          onOpenDashboard={() => {
            if (!activeInstructor) {
              setTeacherAuthModalState({ isOpen: true, mode: 'signin' });
            } else {
              setTeacherView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          onSwitchToStudentPortal={handleSwitchToStudentPortal}
        />
        <TeacherAuthModal
          isOpen={teacherAuthModalState.isOpen}
          initialMode={teacherAuthModalState.mode}
          onClose={() => setTeacherAuthModalState({ isOpen: false, mode: 'signup' })}
          onSuccess={handleTeacherAuthSuccess}
        />
      </>
    );
  }

  const enrollmentStatus = !verifiedEnrollmentsEnabled || !activeStudent
    ? 'ready'
    : verifiedEnrollments?.uid === activeStudent.uid ? verifiedEnrollments.status : 'loading';
  const displayedStudent = !verifiedEnrollmentsEnabled
    ? activeStudent
    : activeStudent && verifiedEnrollments?.uid === activeStudent.uid && verifiedEnrollments.status === 'ready'
      ? { ...activeStudent, enrolledCourses: verifiedEnrollments.courseIds }
      : null;

  if ((currentPage === 'classroom' || currentPage === 'curriculum' || currentPage === 'dashboard') &&
      (!displayedStudent || studentSessionStatus !== 'ready')) {
    if (studentSessionStatus === 'loading' || enrollmentStatus === 'loading') {
      return <LoadingScreen message="Comprobando tu sesión y tus cursos..." />;
    }
    return (
      <div className="min-h-screen bg-[#020713] text-white flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          {studentSessionStatus === 'error' || enrollmentStatus === 'error' ? (
            <>
              <p>No se pudo verificar tu perfil o tus matrículas. Comprueba tu conexión e inténtalo de nuevo.</p>
              <button onClick={() => window.location.reload()} className="btn-gradient-cyan px-4 py-2 rounded-xl text-slate-950 font-bold">
                Reintentar
              </button>
            </>
          ) : (
            <>
              <p>Inicia sesión para acceder a tu cuenta de estudiante.</p>
              <button onClick={openLoginModal} className="btn-gradient-cyan px-4 py-2 rounded-xl text-slate-950 font-bold">
                Iniciar sesión
              </button>
              <button onClick={() => navigateTo('home')} className="block mx-auto text-cyan-400">
                Volver al inicio
              </button>
            </>
          )}
        </div>
        <AuthModal
          isOpen={authModalState.isOpen}
          initialMode={authModalState.mode}
          initialEmail={authModalState.initialEmail}
          targetPlanOrCourse={authModalState.target}
          onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null })}
          onSuccess={handleStudentAuthSuccess}
        />
      </div>
    );
  }

  // 1. VIRTUAL CLASSROOM (Aula Virtual estilo Schoola con video, chat y temario)
  if (currentPage === 'classroom' && displayedStudent) {
    if (verifiedEnrollmentsEnabled &&
        !hasEnrolledClassroom(activeClassroomCourse, displayedStudent.enrolledCourses, catalogCourses)) {
      return (
        <div className="min-h-screen bg-[#020713] text-white flex items-center justify-center p-6">
          <div className="max-w-md text-center space-y-4">
            <p>No tienes acceso activo a esta clase.</p>
            <button onClick={() => setCurrentPage('dashboard')} className="btn-gradient-cyan px-4 py-2 rounded-xl text-slate-950 font-bold">
              Volver al panel
            </button>
          </div>
        </div>
      );
    }
    return (
      <VirtualClassroom
        courseTitle={activeClassroomCourse}
        student={displayedStudent}
        onBackToDashboard={() => {
          setCurrentPage('dashboard');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    );
  }

  // 2. DEDICATED COURSE CURRICULUM & AUTO-LEARNING PLAYER (Unidades, Temas, Diapositivas, Videos, Quizzes y Prácticas)
  if (currentPage === 'curriculum' && displayedStudent) {
    return (
      <CourseCurriculumPlayer
        courseId={activeCurriculumCourseId}
        courseTitle={activeCurriculumCourseTitle}
        student={displayedStudent}
        onBackToDashboard={() => {
          setCurrentPage('dashboard');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onEnterLiveClassroom={(title) => {
          setActiveClassroomCourse(title);
          setCurrentPage('classroom');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    );
  }

  // 3. STUDENT DASHBOARD (Fiel a image_53bfb756.png con métricas, calendario y accesos)
  if (currentPage === 'dashboard' && displayedStudent) {
    return (
      <StudentDashboard
        student={displayedStudent}
        classroomAccess={verifiedEnrollments?.uid === displayedStudent.uid
          ? verifiedEnrollments
          : { status: 'loading', courseIds: [] }}
        onEnterClassroom={handleEnterClassroom}
        onLogout={handleLogout}
        onBackToHome={() => {
          setCurrentPage('home');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenPaymentGateway={openPaymentGateway}
        onUpdateStudent={(updated) => {
          setActiveStudent(updated);
          localStorage.setItem('pca_active_student', JSON.stringify(updated));
        }}
        onOpenCurriculum={(cId, cTitle) => {
          setActiveCurriculumCourseId(cId);
          setActiveCurriculumCourseTitle(cTitle);
          setCurrentPage('curriculum');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenInstructorPortal={handleSwitchToInstructorPortal}
      />
    );
  }

  // 3. If viewing an individual Course Detail Page
  if (selectedCourse) {
    return (
      <div className="min-h-screen bg-[#020713] text-white">
        <CourseDetailPage
          course={selectedCourse}
          onBack={() => {
            setSelectedCourse(null);
            navigate('/cursos');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenPricing={() => setShowPricing(true)}
          onOpenLogin={openLoginModal}
          onOpenSignUp={(courseTitle) => openSignUpModal(courseTitle || selectedCourse.title)}
          onSelectOtherCourse={(course) => {
            setSelectedCourse(course);
            navigate(`/cursos/${course.slug || course.id}`);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          allCourses={catalogCourses}
        />

        {showPricing && (
          <PricingView
            onClose={() => setShowPricing(false)}
            onGoHome={() => navigateTo('home')}
            onSelectCourse={() => {
              setShowPricing(false);
              navigateTo('courses');
            }}
            onOpenSignUp={(planName) => {
              setShowPricing(false);
              openSignUpModal(planName);
            }}
            onNavigateAbout={() => navigateTo('about')}
            onNavigateContact={() => navigateTo('contact')}
            onNavigatePrivacy={() => navigateTo('privacy')}
            onNavigateTerms={() => navigateTo('terms')}
            onNavigateCareers={() => navigateTo('careers')}
            onNavigateHelp={() => navigateTo('help')}
          />
        )}

        <AuthModal
          isOpen={authModalState.isOpen}
          initialMode={authModalState.mode}
          initialEmail={authModalState.initialEmail}
          targetPlanOrCourse={authModalState.target}
          onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null, initialEmail: '' })}
          onSuccess={handleStudentAuthSuccess}
          onOpenPaymentGateway={openPaymentGateway}
        />

        <PaymentGatewayModal
          isOpen={paymentGatewayState.isOpen}
          targetPlanOrCourse={paymentGatewayState.target}
          onClose={() => setPaymentGatewayState({ isOpen: false, target: null })}
          onSuccess={handleStudentAuthSuccess}
        />
      </div>
    );
  }

  // 4. Dedicated Courses Catalog Page
  if (currentPage === 'courses') {
    return (
      <>
        <CoursesCatalogPage
          onBack={() => navigateTo('home')}
          onSelectCourse={(course) => {
            setSelectedCourse(course);
            navigate(`/cursos/${course.slug || course.id}`);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenPricing={() => setShowPricing(true)}
          onOpenLogin={openLoginModal}
          onOpenSignUp={() => openSignUpModal('Cursos Oficiales')}
          onOpenContact={() => navigateTo('contact')}
        />
        {showPricing && (
          <PricingView
            onClose={() => setShowPricing(false)}
            onGoHome={() => navigateTo('home')}
            onSelectCourse={() => {
              setShowPricing(false);
              navigateTo('courses');
            }}
            onOpenSignUp={(planName) => {
              setShowPricing(false);
              openSignUpModal(planName);
            }}
            onNavigateAbout={() => navigateTo('about')}
            onNavigateContact={() => navigateTo('contact')}
            onNavigatePrivacy={() => navigateTo('privacy')}
            onNavigateTerms={() => navigateTo('terms')}
            onNavigateCareers={() => navigateTo('careers')}
            onNavigateHelp={() => navigateTo('help')}
          />
        )}
        <AuthModal
          isOpen={authModalState.isOpen}
          initialMode={authModalState.mode}
          initialEmail={authModalState.initialEmail}
          targetPlanOrCourse={authModalState.target}
          onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null, initialEmail: '' })}
          onSuccess={handleStudentAuthSuccess}
          onOpenPaymentGateway={openPaymentGateway}
        />
        <PaymentGatewayModal
          isOpen={paymentGatewayState.isOpen}
          targetPlanOrCourse={paymentGatewayState.target}
          onClose={() => setPaymentGatewayState({ isOpen: false, target: null })}
          onSuccess={handleStudentAuthSuccess}
        />
      </>
    );
  }

  // 5. Contact Page
  if (currentPage === 'contact') {
    return (
      <>
        <ContactPage
          onBack={() => navigateTo('home')}
          onOpenPricing={() => setShowPricing(true)}
          onOpenCourses={() => navigateTo('courses')}
          onOpenLogin={openLoginModal}
        />
        {showPricing && (
          <PricingView
            onClose={() => setShowPricing(false)}
            onGoHome={() => navigateTo('home')}
            onSelectCourse={() => {
              setShowPricing(false);
              navigateTo('courses');
            }}
            onOpenSignUp={(planName) => {
              setShowPricing(false);
              openSignUpModal(planName);
            }}
          />
        )}
        <AuthModal
          isOpen={authModalState.isOpen}
          initialMode={authModalState.mode}
          initialEmail={authModalState.initialEmail}
          targetPlanOrCourse={authModalState.target}
          onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null, initialEmail: '' })}
          onSuccess={handleStudentAuthSuccess}
          onOpenPaymentGateway={openPaymentGateway}
        />
        <PaymentGatewayModal
          isOpen={paymentGatewayState.isOpen}
          targetPlanOrCourse={paymentGatewayState.target}
          onClose={() => setPaymentGatewayState({ isOpen: false, target: null })}
          onSuccess={handleStudentAuthSuccess}
        />
      </>
    );
  }

  // 6. About Page (Nosotros)
  if (currentPage === 'about') {
    return (
      <>
        <AboutPage
          onBack={() => navigateTo('home')}
          onOpenPricing={() => setShowPricing(true)}
          onOpenCourses={() => navigateTo('courses')}
          onOpenContact={() => navigateTo('contact')}
          onOpenLogin={openLoginModal}
        />
        {showPricing && (
          <PricingView
            onClose={() => setShowPricing(false)}
            onGoHome={() => navigateTo('home')}
            onSelectCourse={() => {
              setShowPricing(false);
              navigateTo('courses');
            }}
            onOpenSignUp={(planName) => {
              setShowPricing(false);
              openSignUpModal(planName);
            }}
          />
        )}
        <AuthModal
          isOpen={authModalState.isOpen}
          initialMode={authModalState.mode}
          initialEmail={authModalState.initialEmail}
          targetPlanOrCourse={authModalState.target}
          onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null, initialEmail: '' })}
          onSuccess={handleStudentAuthSuccess}
          onOpenPaymentGateway={openPaymentGateway}
        />
        <PaymentGatewayModal
          isOpen={paymentGatewayState.isOpen}
          targetPlanOrCourse={paymentGatewayState.target}
          onClose={() => setPaymentGatewayState({ isOpen: false, target: null })}
          onSuccess={handleStudentAuthSuccess}
        />
      </>
    );
  }

  // 7. Footer Subpages
  if (currentPage === 'privacy') {
    return (
      <PrivacyPolicyPage
        onBack={() => navigateTo('home')}
        onOpenPricing={() => setShowPricing(true)}
        onOpenCourses={() => navigateTo('courses')}
      />
    );
  }

  if (currentPage === 'terms') {
    return (
      <TermsOfServicePage
        onBack={() => navigateTo('home')}
        onOpenPricing={() => setShowPricing(true)}
        onOpenCourses={() => navigateTo('courses')}
      />
    );
  }

  if (currentPage === 'careers') {
    return (
      <CareersPage
        onBack={() => navigateTo('home')}
        onOpenPricing={() => setShowPricing(true)}
        onOpenCourses={() => navigateTo('courses')}
      />
    );
  }

  if (currentPage === 'help') {
    return (
      <HelpCenterPage
        onBack={() => navigateTo('home')}
        onOpenPricing={() => setShowPricing(true)}
        onOpenCourses={() => navigateTo('courses')}
        onOpenFAQ={() => navigateTo('faq')}
      />
    );
  }

  if (currentPage === 'faq') {
    return (
      <>
        <FAQPage
          onBack={() => navigateTo('home')}
          onOpenPricing={() => setShowPricing(true)}
          onOpenCourses={() => navigateTo('courses')}
          onOpenAbout={() => navigateTo('about')}
          onOpenContact={() => navigateTo('contact')}
          onOpenSignUp={() => openSignUpModal('Prueba Gratuita 12 Días')}
          onNavigatePrivacy={() => navigateTo('privacy')}
          onNavigateTerms={() => navigateTo('terms')}
          onNavigateCareers={() => navigateTo('careers')}
          onNavigateHelp={() => navigateTo('help')}
          onOpenLogin={openLoginModal}
        />
        {showPricing && (
          <PricingView
            onClose={() => setShowPricing(false)}
            onGoHome={() => navigateTo('home')}
            onSelectCourse={() => {
              setShowPricing(false);
              navigateTo('courses');
            }}
            onOpenSignUp={(planName) => {
              setShowPricing(false);
              openSignUpModal(planName);
            }}
          />
        )}
        <AuthModal
          isOpen={authModalState.isOpen}
          initialMode={authModalState.mode}
          initialEmail={authModalState.initialEmail}
          targetPlanOrCourse={authModalState.target}
          onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null, initialEmail: '' })}
          onSuccess={handleStudentAuthSuccess}
          onOpenPaymentGateway={openPaymentGateway}
        />
        <PaymentGatewayModal
          isOpen={paymentGatewayState.isOpen}
          targetPlanOrCourse={paymentGatewayState.target}
          onClose={() => setPaymentGatewayState({ isOpen: false, target: null })}
          onSuccess={handleStudentAuthSuccess}
        />
      </>
    );
  }

  // 8. Default Home View
  return (
    <div className="min-h-screen bg-surface-dark text-white relative font-sans selection:bg-cyan-500/30">
      {/* Primary Hero Section with Background Looping Video */}
      <HeroSection
        onOpenPricing={() => setShowPricing(true)}
        onOpenLogin={openLoginModal}
        onOpenSignUp={(email) => openSignUpModal('Prueba Gratuita 12 Días', email)}
        onOpenCoursesCatalog={() => navigateTo('courses')}
        onOpenAbout={() => navigateTo('about')}
        onOpenContact={() => navigateTo('contact')}
        onOpenFAQ={() => navigateTo('faq')}
        student={activeStudent}
        onOpenDashboard={() => navigateTo('dashboard')}
        onOpenInstructorPortal={handleSwitchToInstructorPortal}
      />

      {/* Button below hero: 'Explorar Cursos Oficiales' */}
      <div className="relative -mt-10 sm:-mt-16 pb-6 sm:pb-8 flex flex-col items-center justify-center z-20 px-4">
        <button
          onClick={() => navigateTo('courses')}
          className="liquid-glass rounded-full px-5 sm:px-7 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-slate-200 hover:text-white flex items-center gap-2 transition-all hover:bg-cyan-950/40 cursor-pointer shadow-xl border border-cyan-500/30 group"
        >
          <GraduationCap className="w-4 h-4 text-cyan-400" />
          <span>Explorar Cursos Oficiales</span>
          <ChevronDown className="w-3.5 h-3.5 text-cyan-400 group-hover:translate-y-0.5 transition-transform" />
        </button>
      </div>

      {/* Index Preview: 3 courses preview + 'Ver más cursos' button */}
      <div id="courses-section" className="relative z-10 bg-surface-light">
        <CoursesSection
          onSelectCourse={(course) => {
            setSelectedCourse(course);
            navigate(`/cursos/${course.slug || course.id}`);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onNavigateCatalog={() => navigateTo('courses')}
          onOpenPricing={() => setShowPricing(true)}
          onOpenSignUp={(target) => openSignUpModal(target)}
        />
      </div>

      {/* Services and Campus Features Section */}
      <ServicesFeaturesSection
        onOpenSignUp={() => openSignUpModal('Admisión en Línea')}
        onOpenContact={() => navigateTo('contact')}
      />

      {/* Google Reviews Section */}
      <GoogleReviewsSection />

      {/* Main Page Footer with relocated rounded navigator bar */}
      <Footer
        onNavigateHome={() => navigateTo('home')}
        onNavigateCourses={() => navigateTo('courses')}
        onNavigatePricing={() => setShowPricing(true)}
        onNavigateAbout={() => navigateTo('about')}
        onNavigateContact={() => navigateTo('contact')}
        onNavigateFAQ={() => navigateTo('faq')}
        onNavigatePrivacy={() => navigateTo('privacy')}
        onNavigateTerms={() => navigateTo('terms')}
        onNavigateCareers={() => navigateTo('careers')}
        onNavigateHelp={() => navigateTo('help')}
        onOpenLogin={openLoginModal}
        onOpenInstructorPortal={handleSwitchToInstructorPortal}
      />

      {/* Pricing View Modal */}
      {showPricing && (
        <PricingView
          onClose={() => setShowPricing(false)}
          onGoHome={() => {
            setShowPricing(false);
            navigateTo('home');
          }}
          onSelectCourse={() => {
            setShowPricing(false);
            navigateTo('courses');
          }}
          onOpenSignUp={(planName) => {
            setShowPricing(false);
            openSignUpModal(planName);
          }}
          onNavigateAbout={() => {
            setShowPricing(false);
            navigateTo('about');
          }}
          onNavigateContact={() => {
            setShowPricing(false);
            navigateTo('contact');
          }}
          onNavigatePrivacy={() => {
            setShowPricing(false);
            navigateTo('privacy');
          }}
          onNavigateTerms={() => {
            setShowPricing(false);
            navigateTo('terms');
          }}
          onNavigateCareers={() => {
            setShowPricing(false);
            navigateTo('careers');
          }}
          onNavigateHelp={() => {
            setShowPricing(false);
            navigateTo('help');
          }}
        />
      )}

      {/* Keylight & Punta Cana Academy Auth Modal */}
      <AuthModal
        isOpen={authModalState.isOpen}
        initialMode={authModalState.mode}
        initialEmail={authModalState.initialEmail}
        targetPlanOrCourse={authModalState.target}
        onClose={() => setAuthModalState({ isOpen: false, mode: 'signin', target: null, initialEmail: '' })}
        onSuccess={handleStudentAuthSuccess}
        onOpenPaymentGateway={openPaymentGateway}
      />

      {/* Fast & Secure Payment Gateway Modal (Apple Pay, Google Pay, Credit/Debit Card) */}
      <PaymentGatewayModal
        isOpen={paymentGatewayState.isOpen}
        targetPlanOrCourse={paymentGatewayState.target}
        onClose={() => setPaymentGatewayState({ isOpen: false, target: null })}
        onSuccess={handleStudentAuthSuccess}
      />
    </div>
  );
}
