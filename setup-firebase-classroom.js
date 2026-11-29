import admin from 'firebase-admin';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Cargar credenciales
let serviceAccount;
try {
  const credentialsPath = new URL('./firebase-credentials.json', import.meta.url);
  const credentialsData = fs.readFileSync(credentialsPath, 'utf-8');
  serviceAccount = JSON.parse(credentialsData);
  console.log('✅ Credenciales cargadas correctamente');
} catch (error) {
  console.error('❌ Error cargando credenciales:', error.message);
  process.exit(1);
}

// Verificar que el archivo JSON sea válido
if (!serviceAccount.type || !serviceAccount.project_id) {
  console.error('❌ El archivo de credenciales no es válido');
  process.exit(1);
}

try {
  // Inicializar Firebase Admin SDK
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: serviceAccount.project_id
  });
  console.log('✅ Firebase Admin SDK inicializado');
} catch (error) {
  console.error('❌ Error inicializando Firebase:', error.message);
  process.exit(1);
}

const db = admin.firestore();

// Datos de los cursos
const courses = [
  {
    id: 'live_ingles-bilingue-caribe',
    courseId: 'ingles-bilingue-caribe',
    courseTitle: 'Inglés Bilingüe & Inmersión para Hotelería y Negocios'
  },
  {
    id: 'live_programacion-web-fullstack',
    courseId: 'programacion-web-fullstack',
    courseTitle: 'Programación Web Full Stack'
  },
  {
    id: 'live_turismo-hospitalidad-lujo',
    courseId: 'turismo-hospitalidad-lujo',
    courseTitle: 'Turismo & Hospitalidad de Lujo'
  },
  {
    id: 'live_inteligencia-artificial-creativa',
    courseId: 'inteligencia-artificial-creativa',
    courseTitle: 'Inteligencia Artificial Creativa'
  },
  {
    id: 'live_liderazgo-comercial-caribe',
    courseId: 'liderazgo-comercial-caribe',
    courseTitle: 'Liderazgo Comercial del Caribe'
  },
  {
    id: 'live_marketing-digital-turistico',
    courseId: 'marketing-digital-turistico',
    courseTitle: 'Marketing Digital Turístico'
  }
];

async function setupFirestore() {
  try {
    console.log('\n🔄 Iniciando configuración de Firestore...\n');

    for (const course of courses) {
      const docData = {
        isLive: false,
        courseId: course.courseId,
        courseTitle: course.courseTitle,
        teacherName: 'Prof. Nardo Zorrilla',
        topicTitle: 'Clase Virtual en Vivo',
        viewerCount: 0,
        chatMessages: [],
        startedAt: '',
        updatedAt: null,
        createdAt: new Date()
      };

      await db.collection('classroom_sessions').doc(course.id).set(docData);
      console.log(`✅ Documento creado: ${course.id}`);
      console.log(`   Curso: ${course.courseTitle}\n`);
    }

    console.log('✨ ¡Configuración completada con éxito!');
    console.log('📊 Documentos creados: 6');
    console.log('📍 Colección: classroom_sessions');
    console.log('\n✅ Todos los estudiantes podrán ver las clases en vivo ahora.\n');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error durante la configuración:', error.message);
    console.error('Detalles:', error);
    process.exit(1);
  }
}

setupFirestore();
