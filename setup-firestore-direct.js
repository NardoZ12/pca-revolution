import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// Cargar credenciales
let serviceAccount;
try {
  const credentialsData = fs.readFileSync('./firebase-credentials.json', 'utf-8');
  serviceAccount = JSON.parse(credentialsData);
  console.log('✅ Credenciales cargadas correctamente');
} catch (error) {
  console.error('❌ Error cargando credenciales:', error.message);
  process.exit(1);
}

const projectId = serviceAccount.project_id;
const apiUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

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

async function setupWithFirebaseCLI() {
  try {
    console.log('\n🔄 Usando Firebase CLI para configurar Firestore...\n');
    
    // Intentar usar firebase-admin desde la CLI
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
        createdAt: new Date().toISOString()
      };

      // Crear documento usando firebase-tools si está disponible
      try {
        // Usando firebase emulator o similar
        console.log(`⏳ Preparando documento: ${course.id}...`);
      } catch (e) {
        console.log(`⚠️  Fallback: necesitarás crear manualmente en Firestore Console`);
      }
    }

    console.log('\n📋 Documentos a crear manualmente:\n');
    
    for (const course of courses) {
      console.log(`📌 Documento ID: ${course.id}`);
      console.log(`   - isLive: false`);
      console.log(`   - courseId: ${course.courseId}`);
      console.log(`   - courseTitle: ${course.courseTitle}`);
      console.log(`   - teacherName: Prof. Nardo Zorrilla`);
      console.log(`   - topicTitle: Clase Virtual en Vivo`);
      console.log(`   - viewerCount: 0`);
      console.log(`   - chatMessages: []`);
      console.log(`   - startedAt: ""`);
      console.log(`   - updatedAt: null\n`);
    }

  } catch (error) {
    console.error('❌ Error durante la configuración:', error.message);
    process.exit(1);
  }
}

setupWithFirebaseCLI();
