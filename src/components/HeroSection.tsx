import React, { useEffect, useRef, useState } from 'react';
import { Logo } from './Logo.tsx';
import { ArrowRight, CheckCircle2, Menu, X } from 'lucide-react';

interface HeroSectionProps {
  onOpenPricing: () => void;
  onOpenLogin: () => void;
  onOpenSignUp: (email?: string) => void;
  onOpenCoursesCatalog: () => void;
  onOpenAbout: () => void;
  onOpenContact: () => void;
  onOpenFAQ: () => void;
  student?: any;
  onOpenDashboard?: () => void;
  onOpenInstructorPortal?: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onOpenPricing,
  onOpenLogin,
  onOpenSignUp,
  onOpenCoursesCatalog,
  onOpenAbout,
  onOpenContact,
  onOpenFAQ,
  student,
  onOpenDashboard,
  onOpenInstructorPortal,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const fadingOutRef = useRef<boolean>(false);
  const [email, setEmail] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [mobileMenuOpen]);

  // Custom JS requestAnimationFrame fade helper
  const fadeVideoTo = (
    targetOpacity: number,
    durationMs: number,
    onComplete?: () => void
  ) => {
    const video = videoRef.current;
    if (!video) return;

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    const currentStyleOpacity = parseFloat(video.style.opacity);
    const startOpacity = isNaN(currentStyleOpacity) ? 0 : currentStyleOpacity;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const newOpacity = startOpacity + (targetOpacity - startOpacity) * progress;

      if (video) {
        video.style.opacity = newOpacity.toString();
      }

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        if (onComplete) onComplete();
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.style.opacity = '1';

    video.play().catch(() => {
      const handleFirstInteraction = () => {
        video.play().catch(() => {});
        window.removeEventListener('click', handleFirstInteraction);
      };
      window.addEventListener('click', handleFirstInteraction, { once: true });
    });

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, []);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) return;
    setIsSubscribed(true);
    onOpenSignUp(email.trim());
  };

  return (
    <div className="relative min-h-[92vh] md:min-h-screen bg-surface-dark overflow-hidden flex flex-col justify-between selection:bg-cyan-500/30 font-sans">
      {/* Background Looping Video with 17% crop translation */}
      <video
        ref={videoRef}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        className="absolute inset-0 w-full h-full object-cover md:translate-y-[17%] pointer-events-none opacity-40"
        style={{ opacity: 1 }}
      >
        <source
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260328_115001_bcdaa3b4-03de-47e7-ad63-ae3e392c32d4.mp4"
          type="video/mp4"
        />
      </video>

      {/* Cinematic dark blue vignette overlay with cyan light leaks */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#060b14]/90 via-[#060b14]/80 to-[#060b14]" />
      <div className="absolute inset-0 pointer-events-none tex-grid [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
      <div className="absolute top-1/4 right-0 w-[320px] sm:w-[600px] h-[400px] bg-cyan-500/20 blur-[130px] rounded-full pointer-events-none" />

      {/* Navigation bar with centered logo in mobile and removed outside Inscribirse button */}
      <header className="relative z-30 px-3 sm:px-6 py-4 sm:py-6 w-full">
        <div className="liquid-glass rounded-full px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between max-w-5xl mx-auto shadow-2xl border border-cyan-500/20 relative">
          
          {/* DESKTOP Left Side: Logo + Nav links */}
          <div className="hidden md:flex items-center gap-6 lg:gap-8">
            <Logo size="sm" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />

            <nav className="flex items-center gap-5 lg:gap-8 whitespace-nowrap">
              <button
                onClick={onOpenCoursesCatalog}
                className="text-slate-300 hover:text-cyan-400 transition-colors text-xs lg:text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Cursos
              </button>
              <button
                onClick={onOpenAbout}
                className="text-slate-300 hover:text-cyan-400 transition-colors text-xs lg:text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Nosotros
              </button>
              <button
                onClick={onOpenContact}
                className="text-slate-300 hover:text-cyan-400 transition-colors text-xs lg:text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Contacto
              </button>
              <button
                onClick={onOpenPricing}
                className="text-slate-300 hover:text-cyan-400 transition-colors text-xs lg:text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Planes
              </button>
            </nav>
          </div>

          {/* MOBILE: Center the academy name & logo (Requirement 1) */}
          <div className="md:hidden flex-1 flex items-center justify-center pl-7">
            <Logo size="sm" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
          </div>

          {/* DESKTOP Right Side: Ingresar & Inscribirse OR Mi Dashboard */}
          <div className="hidden md:flex items-center gap-3 lg:gap-4">
            {student && onOpenDashboard ? (
              <button
                onClick={onOpenDashboard}
                className="btn-gradient-cyan rounded-full px-5 py-2 text-slate-950 text-xs sm:text-sm font-black shadow-md cursor-pointer whitespace-nowrap flex items-center gap-2 hover:scale-102 transition-all"
              >
                <span>Mi Dashboard</span>
                <span className="w-2 h-2 rounded-full bg-slate-950 animate-pulse" />
              </button>
            ) : (
              <>
                <button
                  onClick={onOpenLogin}
                  className="text-slate-300 hover:text-white transition-colors text-xs sm:text-sm font-semibold px-2 py-1 cursor-pointer"
                >
                  Ingresar
                </button>
                <button
                  onClick={() => onOpenSignUp()}
                  className="btn-gradient-cyan rounded-full px-5 py-2 text-slate-950 text-xs sm:text-sm font-bold shadow-md cursor-pointer whitespace-nowrap"
                >
                  Inscribirse
                </button>
              </>
            )}
          </div>

          {/* MOBILE Right Side: Hamburger Button ONLY (Requirement 1: 'inscribirse' button removed from outside) */}
          <div className="md:hidden flex items-center shrink-0">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/20 cursor-pointer transition-colors"
              aria-label="Abrir menú"
            >
              {mobileMenuOpen ? <X className="w-5 h-5 text-cyan-400" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu with Inscribirse inside */}
        {mobileMenuOpen && (
          <div className="md:hidden mt-2 mx-auto max-w-sm liquid-glass-deep rounded-2xl p-4 border border-cyan-500/30 space-y-3 animate-fadeIn shadow-2xl">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenCoursesCatalog();
              }}
              className="w-full text-left py-2 px-3 text-sm font-semibold text-slate-200 hover:text-cyan-400 hover:bg-cyan-950/40 rounded-xl"
            >
              Cursos Oficiales
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAbout();
              }}
              className="w-full text-left py-2 px-3 text-sm font-semibold text-slate-200 hover:text-cyan-400 hover:bg-cyan-950/40 rounded-xl"
            >
              Nosotros
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenContact();
              }}
              className="w-full text-left py-2 px-3 text-sm font-semibold text-slate-200 hover:text-cyan-400 hover:bg-cyan-950/40 rounded-xl"
            >
              Contacto
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenFAQ();
              }}
              className="w-full text-left py-2 px-3 text-sm font-semibold text-slate-200 hover:text-cyan-400 hover:bg-cyan-950/40 rounded-xl flex items-center justify-between"
            >
              <span>Preguntas Frecuentes (FAQ)</span>
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">Nuevo</span>
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenPricing();
              }}
              className="w-full text-left py-2 px-3 text-sm font-semibold text-slate-200 hover:text-cyan-400 hover:bg-cyan-950/40 rounded-xl"
            >
              Planes de Membresía
            </button>
            {onOpenInstructorPortal && (
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenInstructorPortal();
                }}
                className="w-full text-left py-2 px-3 text-sm font-bold text-cyan-400 hover:bg-cyan-950/40 rounded-xl flex items-center justify-between"
              >
                <span>Instructors Hub (Enseña y Gana Dinero Extra)</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">Docentes</span>
              </button>
            )}
            <div className="pt-2 border-t border-slate-800 flex flex-col gap-2">
              {student && onOpenDashboard ? (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenDashboard();
                  }}
                  className="w-full py-2.5 rounded-xl text-xs font-black btn-gradient-cyan text-slate-950 text-center cursor-pointer shadow-md"
                >
                  Entrar a Mi Dashboard ({student.displayName || 'Estudiante'})
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenLogin();
                    }}
                    className="flex-1 py-2 rounded-xl text-xs font-bold liquid-glass text-white text-center cursor-pointer"
                  >
                    Ingresar
                  </button>
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenSignUp();
                    }}
                    className="flex-1 py-2 rounded-xl text-xs font-bold btn-gradient-cyan text-slate-950 text-center cursor-pointer"
                  >
                    Inscribirme
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Hero content area */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto grid lg:grid-cols-2 items-center gap-10 lg:gap-16 px-5 sm:px-6 pt-10 pb-24 lg:pb-32">
        <div className="text-center lg:text-left">
        <h1 className="text-4xl sm:text-6xl lg:text-7xl xl:text-8xl font-black text-white mb-4 sm:mb-6 tracking-tight drop-shadow-2xl select-none uppercase leading-tight">
          ES TIEMPO DE <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">CRECER</span>
        </h1>

        <div className="max-w-xl w-full space-y-4 mx-auto lg:mx-0">
          {/* Email input bar with cyan liquid glass border */}
          <form
            onSubmit={handleSubscribe}
            className="liquid-glass rounded-full pl-4 sm:pl-6 pr-2 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-3 backdrop-blur-md transition-all border border-cyan-500/30 focus-within:ring-2 focus-within:ring-cyan-400/50"
          >
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Ingresa tu correo electrónico"
              required
              className="text-white placeholder:text-slate-400 text-sm sm:text-base bg-transparent outline-none flex-1 w-full font-normal"
            />
            <button
              type="submit"
              aria-label="Suscribirse al boletín"
              className="btn-gradient-cyan rounded-full p-2.5 sm:p-3 text-slate-950 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center justify-center shrink-0 shadow-md"
            >
              {isSubscribed ? (
                <CheckCircle2 className="w-4 sm:w-5 h-4 sm:h-5 text-emerald-950" />
              ) : (
                <ArrowRight className="w-4 sm:w-5 h-4 sm:h-5" />
              )}
            </button>
          </form>

          {isSubscribed && (
            <p className="text-xs text-cyan-300 font-bold animate-fadeIn">
              ¡Gracias por suscribirte! Te hemos enviado la guía académica de Punta Cana Academy.
            </p>
          )}

          {/* Subtitle text in slate-300 */}
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed font-normal max-w-lg mx-auto lg:mx-0">
            Punta Cana Academy combina aprendizaje práctico, acompañamiento docente y flexibilidad para preparar a estudiantes y profesionales del turismo, tecnología y negocios.
          </p>

          {/* Botón Obtén una prueba gratis (leads to sign-up registration) */}
          <div className="pt-2 sm:pt-4 flex justify-center lg:justify-start">
            <button
              onClick={() => onOpenSignUp()}
              className="btn-gradient-cyan rounded-full px-7 sm:px-9 py-3 sm:py-3.5 text-slate-950 text-xs sm:text-sm font-extrabold shadow-xl shadow-cyan-500/25 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center gap-2"
            >
              <span>Obtén una prueba gratis</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        </div>
        <div className="relative max-w-xl w-full mx-auto animate-float">
          <div className="absolute -inset-4 bg-cyan-500/20 blur-3xl rounded-full" />
          <div className="relative overflow-hidden rounded-2xl border border-cyan-300/30 shadow-2xl shadow-cyan-950/50">
            <img
              src="https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1200&q=80"
              alt="Estudiantes colaborando en un espacio de aprendizaje"
              className="w-full aspect-[4/3] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-surface-dark/80 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 rounded-2xl border border-white/20 bg-slate-950/70 backdrop-blur-md p-4 flex flex-wrap gap-x-8 gap-y-2 text-sm font-bold text-white">
              <span>Aprendizaje práctico</span>
              <span className="text-cyan-300">Acompañamiento docente</span>
            </div>
          </div>
        </div>
      </main>

      <div className="h-6 sm:h-8" />
    </div>
  );
};
