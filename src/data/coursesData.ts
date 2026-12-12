export interface SyllabusItem {
  module: string;
  duration: string;
  topics: string[];
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  instructor: string;
  instructorRole: string;
  instructorAvatar: string;
  level: 'Principiante' | 'Intermedio' | 'Avanzado';
  duration: string;
  schedule: string;
  modality: '100% Virtual' | string;
  students: number;
  rating: number;
  coverImage: string;
  description: string;
  longDescription: string;
  badge?: string;
  highlights: string[];
  whatYouWillLearn: string[];
  syllabus: SyllabusItem[];
  certification: string;
  priceMonthly: string;
  priceIndividual?: number;
  status?: 'published' | 'under_review' | 'draft' | 'deleted';
  ownerUid?: string;
}

export function getCoursePriceDisplay(course: Course): { label: string; value: string } {
  if (typeof course.priceIndividual === 'number' && Number.isFinite(course.priceIndividual) && course.priceIndividual > 0) {
    return { label: 'Precio individual', value: `$${course.priceIndividual.toFixed(2)} USD` };
  }
  const price = course.priceMonthly?.trim();
  return {
    label: price && /\/m(?:es)?$/i.test(price) ? 'Cuota mensual anterior' : 'Precio anterior',
    value: price ? `${price} USD` : 'Precio no disponible',
  };
}

export function getPublicCourseFields(course: Course, status: TeacherCourse['status'], ownerUid: string) {
  if (status !== 'published') return { ownerUid, status };
  return { ...course, ownerUid, status };
}

export const OFFICIAL_COURSE_CATEGORIES = [
  'Idiomas y Lenguas Extranjeras (Inglés General, Francés, Alemán, Ruso, Italiano, Español)',
  'Turismo, Hotelería de Lujo & Ecoturismo del Caribe',
  'Tecnología, Programación Web & Software',
  'Inteligencia Artificial, Automatización & Negocios Digitales',
  'Negocios, Finanzas y Emprendimiento',
  'Gastronomía, Cocina Internacional, Alimentos & Bebidas (A&B)',
  'Marketing Digital, Redes Sociales & Ventas',
  'Administración, Liderazgo & Recursos Humanos',
  'Salud, Primeros Auxilios, Spa & Bienestar',
  'Derecho y Legislación Turística / Laboral',
  'Arte, Fotografía, Diseño Gráfico & Producción Audiovisual'
] as const;

export const OFFICIAL_COURSE_MODALITIES = [
  { value: '100% Virtual', label: '100% Virtual (Campus & Aula en Vivo interactiva)', active: true },
] as const;

export const COURSES_LIST: Course[] = [
  {
    id: 'ingles-bilingue-caribe',
    slug: 'ingles-bilingue-caribe',
    title: 'Inglés Bilingüe & Inmersión para Hotelería y Negocios',
    subtitle: 'Domina el inglés conversacional y profesional con profesores nativos en Punta Cana.',
    category: 'Idiomas y Lenguas Extranjeras (Inglés General, Francés, Alemán, Ruso, Italiano, Español)',
    instructor: 'Prof. Nardo Zorrilla',
    instructorRole: 'Director Académico de Lenguas Extranjeras & Hospitalidad',
    instructorAvatar: '',
    level: 'Intermedio',
    duration: '1 año',
    schedule: 'Lunes a Jueves - 6:30 PM a 8:30 PM (o Modalidad Flexible Online)',
    modality: '100% Virtual',
    students: 1420,
    rating: 4.95,
    coverImage: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1200&auto=format&fit=crop&q=80',
    description: 'Programa intensivo de inmersión lingüística con enfoque en hotelería internacional, atención VIP, negociación y diplomacia corporativa.',
    longDescription: 'Diseñado específicamente para las demandas del sector turístico y corporativo de Punta Cana y el Caribe. Este curso te llevará desde una comunicación básica hasta la fluidez ejecutiva necesaria para trabajar en prestigiosos resorts, agencias de viajes, restaurantes de alto nivel y centros corporativos internacionales.',
    badge: 'Más Popular',
    highlights: [
      'Laboratorio de reducción de acento con nativos',
      'Casos reales de diplomacia y atención VIP',
      'Certificación C1/C2 avalada internacionalmente',
    ],
    whatYouWillLearn: [
      'Fluidez espontánea en conversaciones de negocios y servicio de lujo',
      'Técnicas avanzadas de negociación y resolución de conflictos en inglés',
      'Redacción ejecutiva de correos, propuestas y reportes financieros',
      'Vocabulario especializado en turismo, cadenas hoteleras y aviación comercial',
    ],
    syllabus: [
      {
        module: 'Módulo 1: Fundamentos de Pronunciación y Comunicación Diaria',
        duration: 'Duración por definir',
        topics: ['Fonética y reducción de acento', 'Estructuras dinámicas de conversación', 'Escucha activa en entornos ruidosos de servicio'],
      },
      {
        module: 'Módulo 2: Inglés de Hospitalidad & Atención al Huésped Internacional',
        duration: 'Duración por definir',
        topics: ['Check-in y concierge de ultra lujo', 'Manejo de quejas y situaciones imprevistas', 'Etiqueta gastronómica y tours guiados'],
      },
      {
        module: 'Módulo 3: Negocios, Finanzas y Contratos Turísticos',
        duration: 'Duración por definir',
        topics: ['Presentaciones orales impactantes', 'Negociación con touroperadores', 'Métricas hoteleras (RevPAR, ADR, Occupancy)'],
      },
      {
        module: 'Módulo 4: Simulación Profesional y Examen de Certificación',
        duration: 'Duración por definir',
        topics: ['Entrevistas simuladas con directores de cadenas hoteleras', 'Examen C1 oficial', 'Entrega de diploma y graduación'],
      },
    ],
    certification: 'Diploma de Certificación Bilingüe Avanzado - Punta Cana Academy & Alianzas Internacionales',
    priceMonthly: '$34.98/m',
  },
  {
    id: 'programacion-web-fullstack',
    slug: 'programacion-web-fullstack',
    title: 'Programación Web Full-Stack & UI Moderna',
    subtitle: 'Aprende a programar software real con React, TypeScript, Tailwind CSS y Node.',
    category: 'Tecnología',
    instructor: 'Prof. Nardo Zorrilla',
    instructorRole: 'Staff Full-Stack & Arquitecto Cloud',
    instructorAvatar: '',
    level: 'Principiante',
    duration: '6 meses',
    schedule: 'Lunes y Miércoles - 7:00 PM a 9:00 PM',
    modality: '100% Virtual',
    students: 2100,
    rating: 4.92,
    coverImage: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=1200&auto=format&fit=crop&q=80',
    description: 'Aprende React, TypeScript, Node.js y diseño de interfaces liquid-glass. Crea aplicaciones web listas para producción y trabaja de forma remota.',
    longDescription: 'Conviértete en un desarrollador full-stack altamente cotizado. Desde los fundamentos de HTML, CSS moderno y JavaScript ES6+, hasta arquitecturas reactivas con React 19, integración de APIs, consumo de datos y despliegue profesional en entornos cloud.',
    badge: 'Alta Demanda',
    highlights: [
      'Construcción de 5 aplicaciones reales para tu portafolio',
      'Arquitectura UI moderna y diseño Liquid Glass',
      'Tutoría técnica 1-a-1 y preparación para empleo remoto',
    ],
    whatYouWillLearn: [
      'Desarrollo frontend profesional con React, TypeScript y Tailwind CSS',
      'Arquitectura de APIs backend con Node.js, Express y bases de datos SQL/NoSQL',
      'Autenticación segura con JWT, OAuth y sistemas biométricos Passkey',
      'Despliegue continuo en la nube (Vercel, AWS, Cloud Run) y buenas prácticas de Git',
    ],
    syllabus: [
      {
        module: 'Módulo 1: Fundamentos de la Web Moderna & Git',
        duration: 'Duración por definir',
        topics: ['HTML5 semántico', 'Tailwind CSS avanzado & Glassmorphism', 'Control de versiones con Git & GitHub'],
      },
      {
        module: 'Módulo 2: JavaScript Moderno & TypeScript',
        duration: 'Duración por definir',
        topics: ['ES6+, Asincronía, Promesas, Async/Await', 'Sistema de tipos en TypeScript', 'Manipulación eficiente del DOM'],
      },
      {
        module: 'Módulo 3: React & Arquitectura de Componentes',
        duration: 'Duración por definir',
        topics: ['Hooks, estado global y ciclo de vida', 'Rendimiento y patrones de diseño', 'Consumo de APIs y renderizado interactivo'],
      },
      {
        module: 'Módulo 4: Backend, Bases de Datos & Proyecto Final',
        duration: 'Duración por definir',
        topics: ['Node.js & Express APIs', 'Persistencia de datos', 'Publicación del proyecto final en producción'],
      },
    ],
    certification: 'Certificado Profesional Full-Stack Web Developer - Punta Cana Academy',
    priceMonthly: '$19.45/m',
  },
  {
    id: 'turismo-hospitalidad-lujo',
    slug: 'turismo-hospitalidad-lujo',
    title: 'Gestión de Hotelería de Lujo & Ecoturismo en Punta Cana',
    subtitle: 'Lidera la industria turística del Caribe con las mejores prácticas globales.',
    category: 'Turismo y Hotelería',
    instructor: 'Prof. Nardo Zorrilla',
    instructorRole: 'Gerente & Consultor en Hotelería del Caribe',
    instructorAvatar: '',
    level: 'Avanzado',
    duration: '6 meses',
    schedule: 'Martes y Jueves - 6:30 PM a 8:30 PM',
    modality: '100% Virtual',
    students: 980,
    rating: 4.96,
    coverImage: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?w=1200&auto=format&fit=crop&q=80',
    description: 'Aprende operaciones de resorts 5 estrellas, arquitectura de experiencia de huéspedes VIP y sostenibilidad ambiental en el corazón de Punta Cana.',
    longDescription: 'Punta Cana es el epicentro de la hotelería del Caribe. Este programa exclusivo te brinda acceso directo a metodologías de gestión de clase mundial, estándares Forbes Tradicionales, sistemas de calidad, liderazgo de equipos multidisciplinarios y estrategias sostenibles para optimizar la experiencia del huésped premium.',
    badge: 'Insignia',
    highlights: [
      'Días de inmersión y pasantía en resorts de lujo',
      'Auditoría y certificación de sostenibilidad ambiental',
      'Frameworks de servicio VIP y concierge de alta gama',
    ],
    whatYouWillLearn: [
      'Gestión integral de operaciones de resorts y condohoteles de lujo',
      'Estándares internacionales de calidad Forbes y Leading Hotels of the World',
      'Estrategias de Revenue Management y maximización de ocupación',
      'Planificación de eventos, bodas de destino y turismo de convenciones',
    ],
    syllabus: [
      {
        module: 'Módulo 1: Anatomía de un Resort de Lujo en el Caribe',
        duration: 'Duración por definir',
        topics: ['Estructura departamental y sinergias', 'El viaje del huésped de lujo (Guest Journey Mapping)', 'Liderazgo de equipos multiculturales'],
      },
      {
        module: 'Módulo 2: Revenue Management y Comercialización',
        duration: 'Duración por definir',
        topics: ['Fijación dinámica de tarifas', 'Distribución digital (OTAs, GDS, venta directa)', 'Análisis de rentabilidad por metro cuadrado'],
      },
      {
        module: 'Módulo 3: Ecoturismo y Sostenibilidad Costera',
        duration: 'Duración por definir',
        topics: ['Certificaciones Blue Flag y EarthCheck', 'Manejo de residuos y energía solar en complejos', 'Conservación de arrecifes y playas'],
      },
      {
        module: 'Módulo 4: Proyecto de Consultoría Hotelera',
        duration: 'Duración por definir',
        topics: ['Desarrollo de un plan de operaciones para resort', 'Pitch ante directivos del sector', 'Certificación final'],
      },
    ],
    certification: 'Diplomado Superior en Dirección Hotelera & Sostenibilidad - Punta Cana Academy',
    priceMonthly: '$29.99/m',
  },
  {
    id: 'inteligencia-artificial-creativa',
    slug: 'inteligencia-artificial-creativa',
    title: 'AI Master Class: Inteligencia Artificial Aplicada a Negocios',
    subtitle: 'Domina los modelos generativos, automatización de flujos y herramientas AI del futuro.',
    category: 'Inteligencia Artificial',
    instructor: 'Prof. Nardo Zorrilla',
    instructorRole: 'Catedrático de Inteligencia Artificial & Automatización',
    instructorAvatar: '',
    level: 'Intermedio',
    duration: '3 meses',
    schedule: 'Sábados - 9:00 AM a 1:00 PM',
    modality: '100% Virtual',
    students: 1840,
    rating: 4.93,
    coverImage: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1200&auto=format&fit=crop&q=80',
    description: 'Aprende a integrar herramientas de IA en tus procesos diarios: síntesis de contenido, agentes inteligentes, análisis de datos y generación visual.',
    longDescription: 'La inteligencia artificial ya no es opcional. En esta Master Class práctica, aprenderás a construir flujos automatizados con modelos de lenguaje masivos, diseñar asistentes inteligentes y automatizar tareas clave en áreas como atención al cliente, marketing, analítica y operaciones.',
    badge: 'Nuevo',
    highlights: [
      'Automatización de procesos empresariales con agentes IA',
      'Flujos de síntesis de video, imagen y audio multimodal',
      'Lanzamiento de un proyecto de IA comercial funcional',
    ],
    whatYouWillLearn: [
      'Técnicas avanzadas de Prompt Engineering y razonamiento con modelos de frontera',
      'Creación de chatbots y agentes inteligentes para atención al cliente y ventas',
      'Automatización de reportes, análisis de opiniones de huéspedes y datos turísticos',
      'Generación de assets visuales y de marketing con calidad cinematográfica',
    ],
    syllabus: [
      {
        module: 'Módulo 1: Fundamentos de Modelos de Frontera',
        duration: 'Duración por definir',
        topics: ['Arquitectura de LLMs y modelos multimodales', 'Prompting estructurado', 'Limitaciones, sesgos y privacidad de datos'],
      },
      {
        module: 'Módulo 2: Generación Multimedia y Creativa',
        duration: 'Duración por definir',
        topics: ['Síntesis de imágenes hiperrealistas', 'Video generativo y avatares para e-learning', 'Campañas publicitarias automatizadas'],
      },
      {
        module: 'Módulo 3: Agentes Autónomos y Automatización No-Code / Low-Code',
        duration: 'Duración por definir',
        topics: ['Creación de agentes para atención 24/7', 'Integración con WhatsApp Business y CRMs', 'Análisis de datos en tiempo real'],
      },
      {
        module: 'Módulo 4: Implementación Empresarial & Certificación',
        duration: 'Duración por definir',
        topics: ['Retorno de inversión (ROI) de la IA', 'Defensa de proyecto ante panel evaluador', 'Certificación AI Master Class'],
      },
    ],
    certification: 'Certificado de Especialización en Inteligencia Artificial Aplicada - PCA Tech Labs',
    priceMonthly: '$41.30/m',
  },
  {
    id: 'liderazgo-comercial-caribe',
    slug: 'liderazgo-comercial-caribe',
    title: 'Liderazgo Ejecutivo, Comercio y Negocios Internacionales',
    subtitle: 'Desarrolla visión estratégica para liderar empresas y proyectos de inversión en el Caribe.',
    category: 'Liderazgo',
    instructor: 'Prof. Nardo Zorrilla',
    instructorRole: 'Docente de Alta Dirección & Comercio Internacional',
    instructorAvatar: '',
    level: 'Avanzado',
    duration: '3 meses',
    schedule: 'Viernes - 7:00 PM a 9:30 PM',
    modality: '100% Virtual',
    students: 820,
    rating: 4.89,
    coverImage: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&auto=format&fit=crop&q=80',
    description: 'Estrategias de inversión, régimen de zonas francas, liderazgo de equipos de alto rendimiento y apertura de mercados transfronterizos.',
    longDescription: 'El crecimiento económico de la República Dominicana y la región este demanda líderes con habilidades gerenciales globales. Este programa abarca marcos legales de inversión, liderazgo transformacional, gestión financiera y apertura de nuevos mercados con enfoque regional y internacional.',
    badge: 'Ejecutivo',
    highlights: [
      'Simulaciones de comités de inversión con casos reales',
      'Régimen fiscal y normativo de zonas francas en Rep. Dom.',
      'Mentoría individual con ejecutivos del sector corporativo',
    ],
    whatYouWillLearn: [
      'Habilidades de negociación diplomática y resolución estratégica de disputas',
      'Finanzas corporativas, valoración de proyectos e inversión en bienes raíces',
      'Liderazgo transformacional y gestión del cambio en organizaciones',
      'Atracción de capital extranjero y alianzas público-privadas',
    ],
    syllabus: [
      {
        module: 'Módulo 1: Pensamiento Estratégico y Gobierno Corporativo',
        duration: 'Duración por definir',
        topics: ['Toma de decisiones bajo incertidumbre', 'Métricas de desempeño ejecutivo', 'Cultura de alta responsabilidad'],
      },
      {
        module: 'Módulo 2: Finanzas para la Dirección y Leyes de Inversión',
        duration: 'Duración por definir',
        topics: ['Estructuración de fideicomisos y Ley Confotur', 'Modelos financieros de rentabilidad', 'Estrategias fiscales legales'],
      },
      {
        module: 'Módulo 3: Negociación Internacional y Comunicación de Impacto',
        duration: 'Duración por definir',
        topics: ['Técnicas de Harvard aplicadas a negocios caribeños', 'Presentaciones ejecutivas ante inversionistas', 'Storytelling financiero'],
      },
      {
        module: 'Módulo 4: Capstone de Liderazgo y Plan de Expansión',
        duration: 'Duración por definir',
        topics: ['Presentación final de plan de negocios', 'Panel con ejecutivos invitados', 'Graduación ejecutiva'],
      },
    ],
    certification: 'Diploma Ejecutivo en Alta Dirección & Comercio Internacional - Punta Cana Academy',
    priceMonthly: '$29.99/m',
  },
  {
    id: 'marketing-digital-turistico',
    slug: 'marketing-digital-turistico',
    title: 'Marketing Digital y Redes Sociales para Marcas Turísticas',
    subtitle: 'Construye marcas magnéticas que atraigan viajeros de todo el mundo.',
    category: 'Tecnología',
    instructor: 'Prof. Nardo Zorrilla',
    instructorRole: 'Especialista en Marketing Digital & Crecimiento Turístico',
    instructorAvatar: '',
    level: 'Principiante',
    duration: '3 meses',
    schedule: 'Martes y Jueves - 7:00 PM a 9:00 PM',
    modality: '100% Virtual',
    students: 1250,
    rating: 4.9,
    coverImage: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=1200&auto=format&fit=crop&q=80',
    description: 'Campañas de Meta Ads, TikTok para turismo, Google Search para reservas directas y colaboraciones con creadores de contenido.',
    longDescription: 'Aprende a posicionar hoteles, excursiones, restaurantes y servicios profesionales en los canales digitales que realmente generan conversiones. Domina la pauta publicitaria en redes sociales, SEO local, analítica web y narrativas para atraer viajeros.',
    badge: 'Práctico',
    highlights: [
      'Gestión de presupuesto real en campañas de Meta & Google',
      'Estrategias de contenido viral para destinos turísticos',
      'Optimización de embudos de conversión para reservas directas',
    ],
    whatYouWillLearn: [
      'Segmentación avanzada de turistas internacionales en plataformas publicitarias',
      'Creación de contenido audiovisual atractivo con dispositivos móviles y herramientas pro',
      'Email marketing automatizado para fidelización de huéspedes y clientes',
      'Analítica web y cálculo exacto del retorno de inversión publicitaria (ROAS)',
    ],
    syllabus: [
      {
        module: 'Módulo 1: Identidad de Marca y Estrategia de Contenidos',
        duration: 'Duración por definir',
        topics: ['Posicionamiento de marca en el Caribe', 'Narrativas que enamoran a viajeros', 'Calendario editorial inteligente'],
      },
      {
        module: 'Módulo 2: Publicidad Pagada en Meta Ads & Google',
        duration: 'Duración por definir',
        topics: ['Pixel de Meta y tracking de conversiones', 'Campañas de búsqueda en Google para reservas', 'Retargeting para carritos abandonados'],
      },
      {
        module: 'Módulo 3: Video Marketing en TikTok e Instagram Reels',
        duration: 'Duración por definir',
        topics: ['Guiones con ganchos magnéticos', 'Edición ágil de video turístico', 'Trabajo profesional con influencers'],
      },
      {
        module: 'Módulo 4: Medición, Optimización y Proyecto Final',
        duration: 'Duración por definir',
        topics: ['Dashboards en Google Looker Studio', 'Auditoría de campañas activas', 'Entrega de certificado oficial'],
      },
    ],
    certification: 'Certificado Profesional en Marketing Turístico & Estrategia Digital - Punta Cana Academy',
    priceMonthly: '$24.99/m',
  },
];

import { auth, db } from '../lib/firebase.ts';
import { useSyncExternalStore } from 'react';
import type { TeacherCourse } from '../types/instructor.ts';
import { watchTeacherPublicPhoto } from '../lib/teacherPublicPhoto.ts';
import { buildPublishedCourseCurriculum } from '../lib/publishedCourseCurriculum.ts';
import { 
  collection, 
  doc, 
  onSnapshot, 
  serverTimestamp,
  query,
  where,
  runTransaction
} from 'firebase/firestore';

export function mergeCourseCatalog(baseCourses: Course[], cloudCourses: Course[]): Course[] {
  const cloudById = new Map(cloudCourses.map(course => [course.id, course]));
  const baseIds = new Set(baseCourses.map(course => course.id));
  const mergedBase = baseCourses.flatMap(base => {
    const cloud = cloudById.get(base.id);
    if (!cloud) return [base];
    if (cloud.status !== 'published' || cloud.badge === 'Borrador') return [];
    return [{
      ...base,
      ...cloud,
      description: cloud.description && cloud.description !== 'Curso publicado en Punta Cana Academy.'
        ? cloud.description
        : base.description,
      longDescription: cloud.longDescription?.trim() ? cloud.longDescription : base.longDescription,
      highlights: Array.isArray(cloud.highlights) ? cloud.highlights : base.highlights,
      whatYouWillLearn: Array.isArray(cloud.whatYouWillLearn) ? cloud.whatYouWillLearn : base.whatYouWillLearn,
      syllabus: Array.isArray(cloud.syllabus) ? cloud.syllabus : base.syllabus,
    }];
  });
  const publishedAdditions = cloudCourses.filter(course =>
    !baseIds.has(course.id) && course.status === 'published' && course.badge !== 'Borrador'
  );
  return [...mergedBase, ...publishedAdditions];
}

// In-memory runtime courses cache synced with Firestore
let inMemoryCourses: Course[] = [...COURSES_LIST];
let isFirestoreListening = false;
let catalogSnapshot: { courses: Course[]; error: string | null } = {
  courses: inMemoryCourses,
  error: null,
};
const catalogSubscribers = new Set<() => void>();
let latestCloudCourses: Course[] = [];
const teacherPhotoUrls = new Map<string, string>();
const teacherPhotoSubscriptions = new Map<string, () => void>();

function updateCatalog(courses: Course[], error: string | null) {
  inMemoryCourses = courses;
  catalogSnapshot = { courses, error };
  catalogSubscribers.forEach(listener => listener());
}

function refreshCatalog() {
  const courses = mergeCourseCatalog(COURSES_LIST, latestCloudCourses).map(course => {
    const photo = course.ownerUid ? teacherPhotoUrls.get(course.ownerUid) : undefined;
    return photo ? { ...course, instructorAvatar: photo } : course;
  });
  updateCatalog(courses, catalogSnapshot.error);
}

function syncTeacherPhotoSubscriptions(courses: Course[]) {
  const ownerUids = new Set(courses
    .filter(course => course.status === 'published' && course.ownerUid)
    .map(course => course.ownerUid!));

  for (const [uid, unsubscribe] of teacherPhotoSubscriptions) {
    if (!ownerUids.has(uid)) {
      unsubscribe();
      teacherPhotoSubscriptions.delete(uid);
      teacherPhotoUrls.delete(uid);
    }
  }

  for (const uid of ownerUids) {
    if (teacherPhotoSubscriptions.has(uid)) continue;
    const unsubscribe = watchTeacherPublicPhoto(uid, avatarUrl => {
      if (avatarUrl) teacherPhotoUrls.set(uid, avatarUrl);
      else teacherPhotoUrls.delete(uid);
      refreshCatalog();
    }, error => {
      console.warn('No se pudo actualizar la foto pública del docente:', error);
    });
    teacherPhotoSubscriptions.set(uid, unsubscribe);
  }
}

function subscribeToCatalog(listener: () => void): () => void {
  catalogSubscribers.add(listener);
  initCoursesFirestoreSync();
  return () => catalogSubscribers.delete(listener);
}

export function useCourseCatalog() {
  return useSyncExternalStore(subscribeToCatalog, () => catalogSnapshot, () => catalogSnapshot);
}

function initCoursesFirestoreSync() {
  if (isFirestoreListening || typeof window === 'undefined') return;
  isFirestoreListening = true;

  try {
    const colRef = query(collection(db, 'courses'), where('status', 'in', [
      'published', 'draft', 'under_review', 'deleted',
    ]));
    onSnapshot(colRef, (snapshot) => {
      const cloudCourses: Course[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        cloudCourses.push({
          ...data,
          id: docSnap.id,
          highlights: Array.isArray(data.highlights) ? data.highlights : [],
          whatYouWillLearn: Array.isArray(data.whatYouWillLearn) ? data.whatYouWillLearn : [],
          syllabus: Array.isArray(data.syllabus) ? data.syllabus : [],
        } as Course);
      });
      latestCloudCourses = cloudCourses;
      syncTeacherPhotoSubscriptions(cloudCourses);
      refreshCatalog();
      if (catalogSnapshot.error) updateCatalog(catalogSnapshot.courses, null);
    }, (err) => {
      console.warn('Firestore courses sync warning:', err.message);
      updateCatalog(inMemoryCourses, 'No se pudo actualizar el catálogo. Comprueba tu conexión.');
    });
  } catch (err) {
    console.warn('Failed to bind Firestore courses listener:', err);
    updateCatalog(inMemoryCourses, 'No se pudo actualizar el catálogo. Comprueba tu conexión.');
  }
}

/**
 * Retrieves all courses: the base courses plus any newly published courses by instructors
 */
export function getAllCourses(): Course[] {
  initCoursesFirestoreSync();
  return inMemoryCourses;
}

export function subscribeToTeacherCourses(
  ownerUid: string,
  onCourses: (courses: TeacherCourse[]) => void,
  onError: (error: Error) => void,
): () => void {
  const owned = query(collection(db, 'teacher_courses'), where('ownerUid', '==', ownerUid));
  return onSnapshot(owned, snapshot => {
    onCourses(snapshot.docs.map(item => item.data().course as TeacherCourse));
  }, onError);
}

export async function saveTeacherCourse(
  course: Course | Pick<Course, 'id'>,
  teacherCourse: TeacherCourse,
  ownerUid: string,
  mayClaimOfficialCourse: boolean,
): Promise<void> {
  if (import.meta.env.VITE_ENABLE_COURSE_WRITES !== 'true') {
    throw new Error('La publicación de cursos está suspendida hasta asegurar Firestore.');
  }
  if (!auth.currentUser || auth.currentUser.uid !== ownerUid) {
    throw new Error('La sesión docente no coincide con el propietario del curso.');
  }
  if (teacherCourse.status === 'published' && !('title' in course)) {
    throw new Error('Faltan los datos públicos necesarios para publicar el curso.');
  }
  const isOfficial = COURSES_LIST.some(item => item.id === course.id);
  const publicRef = doc(db, 'courses', course.id);
  const teacherRef = doc(db, 'teacher_courses', course.id);
  const curriculum = teacherCourse.status === 'published'
    ? buildPublishedCourseCurriculum(teacherCourse, 'instructor' in course ? course.instructor : '')
    : null;
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(publicRef);
    const storedTeacherCourse = await transaction.get(teacherRef);
    const storedOwner = existing.exists() ? existing.data().ownerUid : undefined;
    const teacherOwner = storedTeacherCourse.exists() ? storedTeacherCourse.data().ownerUid : undefined;
    if ((storedOwner && storedOwner !== ownerUid) || (teacherOwner && teacherOwner !== ownerUid)) {
      throw new Error('El curso pertenece a otro docente.');
    }
    if (!storedOwner && (isOfficial || existing.exists()) && !(isOfficial && mayClaimOfficialCourse)) {
      throw new Error('El curso anterior necesita una asignación de propietario antes de editarse.');
    }
    transaction.set(publicRef, {
      ...(teacherCourse.status === 'published' && 'title' in course
        ? getPublicCourseFields(course, teacherCourse.status, ownerUid)
        : { ownerUid, status: teacherCourse.status }),
      updatedAt: serverTimestamp(),
    });
    transaction.set(teacherRef, { ownerUid, course: teacherCourse, updatedAt: serverTimestamp() });
    if (curriculum) {
      const { index, units, topics } = curriculum;
      const curriculumRef = doc(db, 'course_curricula', course.id);
      transaction.set(curriculumRef, {
        ...index,
        ownerUid,
        updatedAt: serverTimestamp(),
      });
      for (const unit of units) {
        transaction.set(doc(db, 'course_curricula', course.id, 'revisions', index.activeRevision, 'units', unit.id), {
          ...unit,
          updatedAt: serverTimestamp(),
        });
      }
      for (const topic of topics) {
        transaction.set(doc(db, 'course_curricula', course.id, 'revisions', index.activeRevision, 'topics', topic.id), {
          ...topic,
          updatedAt: serverTimestamp(),
        });
      }
    }
  });
}
export async function removeTeacherCourse(courseId: string, ownerUid: string, mayClaimOfficialCourse: boolean): Promise<void> {
  if (import.meta.env.VITE_ENABLE_COURSE_WRITES !== 'true') {
    throw new Error('La eliminación de cursos está suspendida hasta asegurar Firestore.');
  }
  if (!auth.currentUser || auth.currentUser.uid !== ownerUid) {
    throw new Error('La sesión docente no coincide con el propietario del curso.');
  }
  const isOfficial = COURSES_LIST.some(item => item.id === courseId);
  const publicRef = doc(db, 'courses', courseId);
  const teacherRef = doc(db, 'teacher_courses', courseId);
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(publicRef);
    const storedTeacherCourse = await transaction.get(teacherRef);
    const storedOwner = existing.exists() ? existing.data().ownerUid : undefined;
    const teacherOwner = storedTeacherCourse.exists() ? storedTeacherCourse.data().ownerUid : undefined;
    if ((storedOwner && storedOwner !== ownerUid) || (teacherOwner && teacherOwner !== ownerUid)) {
      throw new Error('El curso pertenece a otro docente.');
    }
    if (!storedOwner && !(isOfficial && mayClaimOfficialCourse)) {
      throw new Error('El curso anterior necesita una asignación de propietario antes de eliminarse.');
    }
    transaction.set(publicRef, { ownerUid, status: 'deleted', updatedAt: serverTimestamp() });
    transaction.delete(teacherRef);
  });
}
