# 🚀 PLAN DE ACCIÓN - CLASES EN VIVO FUNCIONALES

## 📋 OBJETIVO PRINCIPAL
Que cuando un profesor inicie una clase en vivo, **TODOS los estudiantes inscritos:**
1. ✅ Reciban una notificación automática
2. ✅ Vean el botón "Entrar a la Clase" disponible
3. ✅ Puedan acceder a la transmisión en vivo del profesor
4. ✅ Vean video, chat y audio funcionando en tiempo real

---

## 🎯 FASES DE IMPLEMENTACIÓN

### **FASE 1: VERIFICACIÓN (5 minutos)**

Primero, **verifica que Firestore esté configurado correctamente:**

```bash
# En tu navegador, ve a:
# https://console.firebase.google.com
# → tu proyecto
# → Firestore Database
# → Colección: classroom_sessions
```

**Deberías ver 6 documentos:**
- `live_ingles-bilingue-caribe`
- `live_programacion-web-fullstack`
- `live_turismo-hospitalidad-lujo`
- `live_inteligencia-artificial-creativa`
- `live_liderazgo-comercial-caribe`
- `live_marketing-digital-turistico`

**Si NO están:** Ejecuta:
```bash
cd pca-revolution-main
node setup-firebase-classroom.js
```

---

### **FASE 2: ARREGLAR ERRORES EN VirtualClassroom.tsx (30 minutos)**

#### **ERROR 1: Chat pierde mensajes**
**Ubicación:** Líneas 132-142
**Problema:** Reemplaza TODO el chat cada vez en lugar de agregar solo nuevos mensajes

**SOLUCIÓN:**
Cambiar en `src/components/VirtualClassroom.tsx` línea ~137:

```typescript
// ❌ ANTES (MALO - reemplaza todo):
if (session.chatMessages && session.chatMessages.length > 0) {
  setChatMessages(session.chatMessages.map(m => ({
    sender: m.sender + (m.role === 'teacher' ? ' (Docente)' : ''),
    text: m.text,
    time: m.time,
    isUser: m.sender === student.displayName
  })));
}

// ✅ DESPUÉS (BIEN - agrega solo nuevos):
if (session.chatMessages && session.chatMessages.length > 0) {
  setChatMessages(prevMessages => {
    const existingIds = prevMessages.map(m => m.sender + m.text + m.time);
    const newMessages = session.chatMessages || [];
    
    return [
      ...prevMessages,
      ...newMessages
        .filter(m => !existingIds.includes(m.sender + m.text + m.time))
        .map(m => ({
          sender: m.sender + (m.role === 'teacher' ? ' (Docente)' : ''),
          text: m.text,
          time: m.time,
          isUser: m.sender === student.displayName
        }))
    ];
  });
}
```

---

#### **ERROR 2: No hay indicación visual cuando profesor desconecta**
**Ubicación:** Líneas 115-119
**Problema:** La clase simplemente desaparece sin aviso

**SOLUCIÓN:**
Agregar estado y validación en `VirtualClassroom.tsx`:

```typescript
// Agregar al inicio de los states (línea ~400):
const [isTeacherConnected, setIsTeacherConnected] = useState(true);
const [disconnectMessage, setDisconnectMessage] = useState('');

// Modificar el useEffect de Firestore (línea ~110):
useEffect(() => {
  if (!currentCourseObj?.id) return;

  const unsubscribe = subscribeToClassroomSession((session) => {
    // ✅ NUEVO: Detectar cuando profesor desconecta
    if (classroomSession?.isLive && !session.isLive) {
      setIsTeacherConnected(false);
      setDisconnectMessage('El profesor ha finalizado la clase en vivo.');
      
      setTimeout(() => {
        // Mostrar modal o redirigir después de 3 segundos
        onBackToDashboard?.();
      }, 3000);
    }
    
    setClassroomSession(session);
  }, currentCourseObj.id);

  return unsubscribe;
}, [currentCourseObj?.id, classroomSession?.isLive]);

// Mostrar aviso si profesor desconectó:
{!isTeacherConnected && (
  <div className="fixed top-4 right-4 bg-amber-500 text-white px-6 py-3 rounded-lg shadow-lg">
    ⚠️ {disconnectMessage}
  </div>
)}
```

---

#### **ERROR 3: Livestream no se sincroniza correctamente**
**Ubicación:** Líneas 120-130
**Problema:** `liveKitConnected` se queda en false aunque el profesor esté transmitiendo

**SOLUCIÓN:**
Mejorar la lógica de conexión en `VirtualClassroom.tsx`:

```typescript
// Modificar useEffect de LiveKit (línea ~125):
useEffect(() => {
  if (!currentCourseObj?.id || !classroomSession?.isLive) {
    if (liveKitRoomRef.current) {
      liveKitRoomRef.current.disconnect();
      liveKitRoomRef.current = null;
      setLiveKitConnected(false);
    }
    return;
  }

  // ✅ NUEVO: Reintentar conexión si falla
  let retryCount = 0;
  const maxRetries = 3;

  const attemptConnection = async () => {
    try {
      const { room } = await createLiveKitSession({
        roomName: `pca-course-${currentCourseObj.id}`,
        participantName: `student-${student.displayName}`,
        participantIdentity: `student-${student.uid}`,
        role: 'student'
      });
      
      liveKitRoomRef.current = room;
      setLiveKitConnected(true);
      retryCount = 0; // Reset retry counter on success
    } catch (error) {
      console.warn(`LiveKit connection attempt ${retryCount + 1} failed:`, error);
      
      if (retryCount < maxRetries) {
        retryCount++;
        // Reintentar después de 2 segundos
        setTimeout(attemptConnection, 2000);
      } else {
        setLiveKitConnected(false);
        console.error('Failed to connect to LiveKit after 3 attempts');
      }
    }
  };

  attemptConnection();

  return () => {
    if (liveKitRoomRef.current) {
      liveKitRoomRef.current.disconnect();
      liveKitRoomRef.current = null;
      setLiveKitConnected(false);
    }
  };
}, [currentCourseObj?.id, classroomSession?.isLive, student.displayName, student.uid]);
```

---

### **FASE 3: MEJORAR TeacherDashboard.tsx (20 minutos)**

#### **VERIFICACIÓN: TeacherDashboard SÍ EXISTE y tiene funcionalidad**

El profesor PUEDE iniciar clase con:
1. Click en la tab "classroom"
2. Click en botón "Iniciar Clase en Vivo"
3. Se abre modal para seleccionar curso
4. Click en "Confirmar"

**Lo que FALTA:**
1. ✅ Indicador visual de estudiantes conectados (en tiempo real)
2. ✅ Mejor manejo de errores si LiveKit falla
3. ✅ Grabar la clase automáticamente

#### **MEJORA 1: Mostrar contador de estudiantes en tiempo real**

**Ubicación:** TeacherDashboard.tsx, en la sección de classroom (busca "Transmitiendo en directo")

Agregar después de `{isLiveActive && (`:

```typescript
{isLiveActive && (
  <div className="text-xs text-cyan-300 font-semibold">
    👥 {classroomSession?.viewerCount || 1} estudiante(s) conectado(s)
  </div>
)}
```

---

#### **MEJORA 2: Validar que LiveKit esté conectado ANTES de permitir transmitir**

**Ubicación:** Función `handleConfirmStartLiveSession`

Cambiar:
```typescript
// ❌ ANTES: Asume que siempre funciona
createLiveKitSession({...});

// ✅ DESPUÉS: Valida que funcione
createLiveKitSession({...})
  .then(({ room }) => {
    // Solo marcar como en vivo si LiveKit conectó
    updateClassroomSession({
      isLive: true,
      startedAt: new Date().toISOString()
    }, selectedLiveCourseId);
  })
  .catch((error) => {
    // Si falla LiveKit, NO iniciar la clase
    showToast('Error: No se pudo conectar a LiveKit. Intenta de nuevo.');
  });
```

---

### **FASE 4: CREAR NOTIFICACIONES AUTOMÁTICAS (25 minutos)**

#### **PROBLEMA ACTUAL:**
Estudiantes NO reciben notificación cuando profesor inicia clase.

#### **SOLUCIÓN:**
Crear notificación de Firestore Cloud Function (backend)

**Archivo a crear:** `functions/src/notifications.ts`

```typescript
import * as functions from "firebase-functions";
import * as admin from "firebase-admin";

const db = admin.firestore();

// Cuando profesor cambia isLive a true
export const notifyStudentOfLiveClass = functions.firestore
  .document('classroom_sessions/{sessionId}')
  .onUpdate(async (change, context) => {
    const before = change.before.data();
    const after = change.after.data();

    // Si cambió de no-vivo a vivo
    if (!before.isLive && after.isLive) {
      const courseId = after.courseId;
      const courseName = after.courseTitle;
      const teacherName = after.teacherName;

      // Obtener todos los estudiantes inscritos en este curso
      const studentsSnapshot = await db.collection('student_enrollments')
        .where('courseId', '==', courseId)
        .get();

      const batch = db.batch();

      studentsSnapshot.docs.forEach(doc => {
        // Crear notificación para cada estudiante
        const notifRef = db.collection('notifications').doc();
        batch.set(notifRef, {
          studentId: doc.data().studentId,
          type: 'live_class_started',
          title: `${teacherName} está dando clase en vivo`,
          message: `Entra ahora a ${courseName}`,
          courseId: courseId,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          read: false
        });
      });

      await batch.commit();
    }

    // Si cambió de vivo a no-vivo
    if (before.isLive && !after.isLive) {
      const courseId = after.courseId;

      // Crear notificación de fin de clase
      const studentsSnapshot = await db.collection('student_enrollments')
        .where('courseId', '==', courseId)
        .get();

      const batch = db.batch();

      studentsSnapshot.docs.forEach(doc => {
        const notifRef = db.collection('notifications').doc();
        batch.set(notifRef, {
          studentId: doc.data().studentId,
          type: 'live_class_ended',
          title: 'La clase en vivo ha finalizado',
          message: 'Puedes ver la grabación en tu dashboard',
          courseId: courseId,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          read: false
        });
      });

      await batch.commit();
    }
  });
```

---

### **FASE 5: ACTUALIZAR ESTRUCTURA DE FIRESTORE (10 minutos)**

#### **AGREGAR CAMPOS NECESARIOS:**

En Firestore Console, edita cada documento en `classroom_sessions` y agrega:

```json
{
  "teacherId": "uid_del_profesor",
  "connectedStudents": [],
  "recordingUrl": "",
  "status": "ACTIVE",  // o "PAUSED", "ENDED"
  "maxViewers": 100,
  "lastHeartbeat": null
}
```

---

## 📊 FLUJO COMPLETO - CÓMO DEBERÍA FUNCIONAR

### **PASO 1: PROFESOR INICIA CLASE**
```
1. Profesor entra a su TeacherDashboard
2. Va a tab "classroom"
3. Click en "Iniciar Clase en Vivo"
4. Selecciona el curso
5. Click en "Confirmar"
6. Se conecta a LiveKit y empieza a transmitir
7. Firestore: classroom_sessions[courseId].isLive = true
```

### **PASO 2: ESTUDIANTES RECIBEN NOTIFICACIÓN**
```
1. Cloud Function detecta cambio en isLive
2. Busca estudiantes inscritos en ese curso
3. Crea documento en colección "notifications"
4. StudentDashboard recibe notificación en tiempo real
5. Estudiante ve: "Prof. X inició clase en Y"
```

### **PASO 3: ESTUDIANTES ENTRAN A LA CLASE**
```
1. Estudiante ve notificación en StudentDashboard
2. Click en "Entrar a la Clase"
3. Se conecta a LiveKit con VirtualClassroom
4. Ve video, audio y chat del profesor en tiempo real
5. Firestore: classroom_sessions[courseId].viewerCount += 1
```

### **PASO 4: ESTUDIANTES INTERACTÚAN**
```
1. Pueden escribir en el chat
2. Profesor ve sus mensajes
3. Pueden levantar la mano (feature futura)
4. Pueden activar/desactivar cámara
```

### **PASO 5: PROFESOR TERMINA CLASE**
```
1. Profesor click "Finalizar Clase en Vivo"
2. Firestore: classroom_sessions[courseId].isLive = false
3. Estudiantes reciben notificación "Clase finalizada"
4. Se desconectan automáticamente
5. La clase se graba (si está activado)
```

---

## 🔧 PRUEBAS QUE DEBES HACER

### **Test 1: Verificar Firestore**
```bash
# Abre la consola de Firebase
# Ve a Firestore Database
# Verifica que existan 6 documentos en classroom_sessions
```

### **Test 2: Profesor inicia clase**
```
1. Abre navegador 1 → TeacherDashboard
2. Va a "classroom"
3. Click "Iniciar Clase en Vivo"
4. Verifica que Firestore muestre isLive=true
```

### **Test 3: Estudiante ve la clase**
```
1. Abre navegador 2 (incógnita/privado) → StudentDashboard
2. Inscribirse al mismo curso (si no está inscrito)
3. Debe ver notificación de clase en vivo O botón "Entrar a la Clase"
4. Click en "Entrar a la Clase"
5. Debe ver video y chat
```

### **Test 4: Chat funciona**
```
1. Profesor escribe en chat
2. Estudiante debe recibirlo en < 1 segundo
3. Estudiante escribe en chat
4. Profesor debe recibirlo en < 1 segundo
```

### **Test 5: Profesor termina clase**
```
1. Profesor click "Finalizar Clase en Vivo"
2. Firestore: isLive cambia a false
3. Estudiante debe ver aviso "Clase finalizada"
4. Se desconecta automáticamente
```

---

## ⚠️ SI ALGO NO FUNCIONA

### **Problema: "Class appears offline"**
**Solución:**
1. Verifica que `classroom_sessions` documento exista
2. Verifica que `isLive = true`
3. Verifica que LiveKit esté disponible (ping a api.livekit.io)
4. Revisa console del navegador (F12 → Console) para errores

### **Problema: Chat no sincroniza**
**Solución:**
1. Verifica que `chatMessages` sea un array en Firestore
2. Revisa que syncService.ts está escuchando cambios
3. Verifica que no hay "CORS" errors en Network tab

### **Problema: Estudiante no ve al profesor**
**Solución:**
1. Verifica que profesor activó su cámara
2. Revisa que LiveKit conectó correctamente
3. Verifica permisos de cámara/micrófono
4. Intenta en incógnito para limpiar cache

---

## 📝 CHECKLIST FINAL

- [ ] Firestore tiene 6 documentos en `classroom_sessions`
- [ ] Profesor PUEDE iniciar clase desde TeacherDashboard
- [ ] Cuando profesor inicia, Firestore cambia `isLive` a true
- [ ] Chat en VirtualClassroom no pierde mensajes
- [ ] Estudiante ve video del profesor cuando entra a la clase
- [ ] Cuando profesor termina, estudiante ve notificación
- [ ] ViewerCount incrementa cuando estudiante entra
- [ ] ViewerCount decrementa cuando estudiante sale

---

## 🎯 PRÓXIMAS FASES (Después de que esto funcione)

1. **Cloud Functions para notificaciones push**
2. **Grabar clases automáticamente**
3. **Screen sharing del profesor**
4. **Levantar la mano (hand raise)**
5. **Reacciones en tiempo real (👍 ❤️ 🎉)**
6. **Transcripción en vivo (IA)**
7. **Whiteboard colaborativo**

---

**¿Listo para empezar? Comienza con FASE 1 (Verificación) y me avisas qué encontraste en Firestore.** 🚀
