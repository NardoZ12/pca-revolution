import React from 'react';
import { Reveal } from './Reveal.tsx';
import { 
  FileCheck, 
  Clock, 
  Monitor, 
  Award, 
  Briefcase, 
  ArrowRight,
  Headphones
} from 'lucide-react';

interface ServicesFeaturesSectionProps {
  onOpenSignUp?: () => void;
  onOpenContact?: () => void;
}

export const ServicesFeaturesSection: React.FC<ServicesFeaturesSectionProps> = ({
  onOpenSignUp,
  onOpenContact,
}) => {
  const services = [
    {
      title: 'Admisión en Línea',
      badge: '100% Digital & Inmediato',
      description: 'Proceso de registro ágil desde cualquier dispositivo móvil o computadora. Matrícula instantánea con acceso a tu prueba de 12 días sin papeleos ni filas.',
      icon: FileCheck,
      color: 'from-cyan-400 to-sky-500',
      accentColor: 'bg-cyan-400',
    },
    {
      title: 'Clases a tu Ritmo 100% Online',
      badge: 'Flexibilidad de Horarios',
      description: 'Aprende según tu disponibilidad de tiempo. Plataforma disponible las 24 horas del día para compatibilizar el estudio con tus turnos laborales en hotelería o negocios.',
      icon: Clock,
      color: 'from-sky-400 to-blue-500',
      accentColor: 'bg-sky-400',
    },
    {
      title: 'Aula Virtual Moderna',
      badge: 'Campus Interactivo & Soporte',
      description: 'Entorno digital de alta velocidad con laboratorios prácticos, recursos descargables, foros con docentes y mesa de ayuda permanente para resolver cualquier duda.',
      icon: Headphones,
      color: 'from-cyan-300 to-teal-400',
      accentColor: 'bg-amber-400',
    },
    {
      title: 'Certificación Oficial',
      badge: 'Código QR Verificable',
      description: 'Diplomas y certificados oficiales que respaldan tus competencias y horas académicas ante cadenas hoteleras, corporaciones y empresas tecnológicas del país.',
      icon: Award,
      color: 'from-amber-300 to-yellow-500',
      accentColor: 'bg-cyan-400',
    },
    {
      title: 'Inmersión en el Campo Laboral',
      badge: 'Bolsa de Empleo & Pasantías',
      description: 'Vinculación directa con los principales empleadores de Punta Cana y Bávaro. Asesoría para entrevistas en inglés, preparación de CV y canalización a vacantes prioritarias.',
      icon: Briefcase,
      color: 'from-emerald-400 to-cyan-500',
      accentColor: 'bg-sky-400',
    },
  ];

  return (
    <section className="py-20 sm:py-24 px-4 sm:px-6 relative overflow-hidden bg-white selection:bg-cyan-500/30 font-sans">
      <div className="absolute inset-0 tex-dots-light [mask-image:linear-gradient(to_bottom,black,transparent_60%)] pointer-events-none" />
      <div className="max-w-7xl mx-auto relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-50 text-xs font-bold uppercase tracking-wider text-cyan-800 mb-3 border border-cyan-100">
            <Monitor className="w-4 h-4 text-cyan-700" />
            <span>Servicios & Metodología Integral</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight leading-tight">
            Todo lo que necesitas para <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-600 to-blue-600">crecer</span>
          </h2>
          <p className="text-slate-600 text-sm md:text-base mt-4 leading-relaxed">
            Diseñamos una experiencia formativa online con el acompañamiento de docentes y la comodidad de nuestra aula virtual.
          </p>
        </div>

        {/* 5 Services Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {services.map((item, idx) => {
            const IconComponent = item.icon;
            return (
              <Reveal key={idx} delay={(idx % 3) * 0.1} className={idx === 4 ? 'md:col-span-2 lg:col-span-1' : ''}>
              <div
                className={`shine h-full bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 hover:border-cyan-300 transition-all duration-300 flex flex-col justify-between group shadow-lg shadow-slate-200/50 hover:-translate-y-1`}
              >
                <div>
                  {/* Icon Card styled like reference image_a3ec1478.png */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-cyan-50 flex items-center justify-center mb-6 text-cyan-700 group-hover:scale-105 transition-transform">
                    <IconComponent className="w-8 h-8 sm:w-10 sm:h-10 stroke-[1.75]" />
                  </div>

                  {/* Badge */}
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-cyan-700 block mb-2">
                    {item.badge}
                  </span>

                  {/* Title */}
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mb-2 leading-snug">
                    {item.title}
                  </h3>

                  {/* Accent Line matching reference yellow/cyan bar */}
                  <div className={`w-12 h-1 rounded-full ${item.accentColor} mb-4 group-hover:w-16 transition-all duration-300`} />

                  {/* Description */}
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                {/* Subfooter in card */}
                <div className="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-slate-600 group-hover:text-cyan-700 transition-colors">
                  <span>Punta Cana Academy</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
              </Reveal>
            );
          })}
        </div>

        <div className="mt-20">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-cyan-700 mb-3">Experiencia académica</p>
            <h3 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">Aprendizaje para el mundo real</h3>
            <p className="mt-3 text-slate-600">Explora las áreas de formación que impulsan tu futuro profesional.</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: 'Aprendizaje práctico', image: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=900&q=80' },
              { label: 'Diseño y tecnología', image: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=900&q=80' },
              { label: 'Idiomas', image: 'https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=900&q=80' },
              { label: 'Negocios y marketing', image: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80' },
            ].map((item) => (
              <div key={item.label} className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-slate-200 shadow-lg group">
                <img src={item.image} alt="" loading="lazy" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent" />
                <span className="absolute bottom-4 left-4 right-4 text-white text-sm font-bold">{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Banner Card */}
        <div className="relative isolate overflow-hidden mt-12 sm:mt-16 bg-surface-banner rounded-2xl p-6 sm:p-10 border border-cyan-500/30 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
          <img src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1600&q=80" alt="" loading="lazy" className="absolute inset-0 -z-20 w-full h-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1120]/95 via-[#0b1120]/90 to-[#0b1120]/75" />
          <div className="absolute inset-0 -z-10 tex-grid opacity-70" />
          <div className="text-center md:text-left max-w-xl">
            <h3 className="text-xl sm:text-2xl font-black text-white mb-2">
              ¿Listo para dar el siguiente paso en tu carrera?
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Inscríbete hoy en cualquiera de nuestros programas y disfruta de 12 días de acceso gratuito para comprobar nuestra calidad.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
            {onOpenSignUp && (
              <button
                onClick={onOpenSignUp}
                className="btn-gradient-cyan px-6 py-3 rounded-full text-xs sm:text-sm font-bold text-slate-950 shadow-md hover:scale-105 transition-all cursor-pointer whitespace-nowrap"
              >
                Inscribirme Ahora (12 Días Gratis)
              </button>
            )}
            {onOpenContact && (
              <button
                onClick={onOpenContact}
                className="liquid-glass px-6 py-3 rounded-full text-xs sm:text-sm font-bold text-white border border-cyan-500/30 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                Hablar con Admisiones
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
