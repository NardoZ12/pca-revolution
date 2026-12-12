import React, { useState, useEffect, useRef } from 'react';
import { Course, getCoursePriceDisplay, useCourseCatalog } from '../data/coursesData.ts';
import { 
  Clock, 
  ArrowRight, 
  Check, 
  Award,
  Globe2,
  Code2,
  Compass,
  Bot,
  Sparkles
} from 'lucide-react';

interface AnimatedCourseCardProps {
  course: Course;
  index: number;
  onSelectCourse: (course: Course) => void;
  onOpenPricing?: () => void;
  onOpenSignUp?: (target: string) => void;
}

const AnimatedCourseCard: React.FC<AnimatedCourseCardProps> = ({ course, index, onSelectCourse, onOpenPricing, onOpenSignUp }) => {
  const [isVisible, setIsVisible] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.1,
        rootMargin: '0px 0px -40px 0px',
      }
    );

    observer.observe(cardEl);

    return () => {
      observer.disconnect();
    };
  }, []);

  const delayMs = (index % 3) * 80;

  return (
    <div
      ref={cardRef}
      style={{
        transitionDelay: `${delayMs}ms`,
      }}
      onClick={() => onSelectCourse(course)}
      className={`bg-white rounded-2xl p-4 sm:p-5 flex flex-col justify-between transition-all duration-700 ease-out border border-slate-200 group relative cursor-pointer ${
        isVisible
          ? 'opacity-100 translate-y-0 scale-100 blur-none'
          : 'opacity-0 translate-y-12 scale-[0.97] blur-[2px] pointer-events-none'
      } hover:-translate-y-1 hover:border-cyan-400 shadow-lg shadow-slate-200/60`}
    >
      <div>
        {/* Cover Thumbnail Preview */}
        <div className="relative rounded-xl overflow-hidden mb-5 aspect-video bg-slate-100">
          <img
            src={course.coverImage}
            alt={course.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060b14]/70 via-transparent to-black/20 pointer-events-none" />

          {/* Etiqueta de Certificación Oficial */}
          <div className="absolute top-3 left-3 bg-cyan-50 text-cyan-800 text-[10px] font-bold px-2.5 py-1 rounded-full shadow-md flex items-center gap-1">
            <span>100% Online</span>
          </div>

          {course.badge && (
            <span className="absolute top-3 right-3 bg-black/80 text-white text-[10px] font-bold px-2.5 py-1 rounded-full border border-white/20 shadow-md">
              {course.badge}
            </span>
          )}

          <div className="absolute bottom-3 left-3 flex items-center gap-1.5 text-[11px] font-bold text-white bg-black/70 backdrop-blur-md px-3 py-1 rounded-full border border-white/20">
            {course.category === 'Idiomas' && <Globe2 className="w-3.5 h-3.5 text-cyan-400" />}
            {course.category === 'Tecnología' && <Code2 className="w-3.5 h-3.5 text-sky-400" />}
            {course.category === 'Turismo y Hotelería' && <Compass className="w-3.5 h-3.5 text-amber-400" />}
            {course.category === 'Inteligencia Artificial' && <Bot className="w-3.5 h-3.5 text-cyan-300" />}
            {course.category === 'Liderazgo' && <Award className="w-3.5 h-3.5 text-purple-400" />}
            <span>{course.category}</span>
          </div>
        </div>

        {/* Title */}
        <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 leading-snug group-hover:text-cyan-700 transition-colors">
          {course.title}
        </h3>

        {/* Description in slate-300 */}
        <p className="text-slate-600 text-xs sm:text-sm leading-relaxed mb-4 line-clamp-2">
          {course.description}
        </p>

        {/* Highlights */}
        <div className="space-y-1.5 mb-5 pt-3 border-t border-slate-100">
          {(Array.isArray(course.highlights) ? course.highlights : []).slice(0, 2).map((h, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-slate-600">
              <Check className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
              <span className="truncate">{h}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Meta & Pricing */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-cyan-700" />
            <span>{course.duration}</span>
          </div>
          <div className="flex items-center gap-1 font-semibold text-cyan-800 bg-cyan-50 px-2.5 py-1 rounded-md">
            <Award className="w-3.5 h-3.5" />
            <span>Certificación Oficial</span>
          </div>
        </div>

        {/* Price & Gold Button: Gratis con Pro Caribe */}
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-slate-600">{getCoursePriceDisplay(course).label}:</span>
            <span className="text-sm font-black text-cyan-800">{getCoursePriceDisplay(course).value}</span>
          </div>
          
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onOpenSignUp) {
                onOpenSignUp('Membresía Pro Caribe');
              } else if (onOpenPricing) {
                onOpenPricing();
              }
            }}
            className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:from-amber-400 hover:to-amber-600 text-slate-950 text-xs font-black uppercase tracking-wider shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-amber-200"
            title="Consultar la membresía Pro Caribe"
          >
            <Sparkles className="w-3.5 h-3.5 text-slate-950 fill-slate-950" />
            <span>Consultar Pro Caribe</span>
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectCourse(course);
          }}
          className="w-full py-2.5 rounded-full bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-bold transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 active:scale-95"
        >
          <span>Ver cursos</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface CoursesSectionProps {
  onSelectCourse: (course: Course) => void;
  onNavigateCatalog: () => void;
  onOpenPricing: () => void;
  onOpenSignUp?: (target: string) => void;
}

export const CoursesSection: React.FC<CoursesSectionProps> = ({ 
  onSelectCourse, 
  onNavigateCatalog,
  onOpenPricing,
  onOpenSignUp
}) => {
  const { courses, error } = useCourseCatalog();

  return (
    <section className="relative z-20 py-16 sm:py-20 px-4 sm:px-6 max-w-7xl mx-auto selection:bg-cyan-500/30 font-sans">
      {/* Section Header */}
      <div className="text-center mb-10 sm:mb-12">
        <h2 className="text-3xl sm:text-5xl md:text-6xl font-black text-ink-light tracking-tight mb-4 leading-tight">
          Construye tu futuro <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-600 to-blue-600">Hoy mismo.</span>
        </h2>
        <p className="text-copy-light max-w-2xl mx-auto text-sm md:text-base leading-relaxed">
          Punta Cana Academy combina aprendizaje práctico, acompañamiento docente y flexibilidad para preparar a estudiantes y profesionales del turismo, tecnología y negocios.
        </p>
      </div>

      {/* Course Cards Preview Grid (Top 3 on Index) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 mb-12">
        {courses.map((course, index) => (
          <AnimatedCourseCard
            key={course.id}
            course={course}
            index={index}
            onSelectCourse={onSelectCourse}
            onOpenPricing={onOpenPricing}
            onOpenSignUp={onOpenSignUp}
          />
        ))}
      </div>
      {error && <p role="alert" className="mb-6 text-center text-sm text-red-700">{error}</p>}

      {/* Requirement 2: Botón 'Ver más cursos' que lleva a la página dedicada a los cursos */}
      <div className="flex justify-center">
        <button
          onClick={onNavigateCatalog}
          className="bg-cyan-700 hover:bg-cyan-600 rounded-full px-8 sm:px-10 py-3.5 sm:py-4 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-cyan-700/20 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center gap-2.5"
        >
          <span>Ver más cursos</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
