#!/usr/bin/env node

/**
 * Script para crear documentos en Firestore
 * Uso: node setup-manual.js
 * 
 * Este script necesita que tengas autenticado firebase-cli
 * Antes de ejecutar, asegúrate de haber ejecutado: firebase login
 */

import fs from 'fs';

console.log('\n' + '='.repeat(70));
console.log('🔧 CONFIGURACIÓN MANUAL DE FIRESTORE');
console.log('='.repeat(70) + '\n');

console.log('Como no podemos usar el SDK directamente, aquí está el proceso manual:\n');

console.log('📋 PASO 1: Ir a Firebase Console');
console.log('   URL: https://console.firebase.google.com/');
console.log('   Proyecto: crucial-chalice-382611\n');

console.log('📋 PASO 2: Ir a Firestore Database');
console.log('   En el menú lateral, haz click en "Firestore Database"\n');

console.log('📋 PASO 3: Crear Colección (si no existe)');
console.log('   - Haz click en "+ Create collection"');
console.log('   - Nombre: classroom_sessions');
console.log('   - Haz click en "Create"\n');

console.log('📋 PASO 4: Crear Documentos\n');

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

for (let i = 0; i < courses.length; i++) {
  const course = courses[i];
  
  console.log(`\n📌 DOCUMENTO ${i + 1} de ${courses.length}:`);
  console.log(`   Document ID: ${course.id}`);
  console.log(`\n   Campos a agregar:`);
  console.log(`   - isLive: false (boolean)`);
  console.log(`   - courseId: ${course.courseId} (string)`);
  console.log(`   - courseTitle: ${course.courseTitle} (string)`);
  console.log(`   - teacherName: Prof. Nardo Zorrilla (string)`);
  console.log(`   - topicTitle: Clase Virtual en Vivo (string)`);
  console.log(`   - viewerCount: 0 (number)`);
  console.log(`   - chatMessages: [] (array)`);
  console.log(`   - startedAt: "" (string)`);
  console.log(`   - updatedAt: null (null)\n`);
  
  console.log(`   ${'-'.repeat(66)}`);
}

console.log('\n' + '='.repeat(70));
console.log('✅ INSTRUCCIONES COMPLETADAS');
console.log('='.repeat(70));
console.log('\n💡 PRÓXIMOS PASOS:');
console.log('   1. Abre Firefox o Chrome');
console.log('   2. Ve a: https://console.firebase.google.com/');
console.log('   3. Selecciona el proyecto "crucial-chalice-382611"');
console.log('   4. Ve a Firestore Database');
console.log('   5. Crea la colección "classroom_sessions"');
console.log('   6. Para cada documento de arriba:');
console.log('      a. Haz click en "+ Add document"');
console.log('      b. Ingresa el Document ID');
console.log('      c. Agrega todos los campos listados');
console.log('      d. Haz click en Save');
console.log('\n📌 Alternativamente, usa la extensión de Firebase en VS Code');
console.log('   que ya tienes conectada.\n');

process.exit(0);
