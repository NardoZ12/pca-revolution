# 🛠️ GUÍA PASO A PASO - IMPLEMENTACIÓN DE FIXES

## FIX #1: Arreglar Chat que Pierde Mensajes ⏱️ 10 minutos

### PROBLEMA
Cuando llega un mensaje nuevo, se reemplaza TODO el chat en lugar de agregar solo el nuevo mensaje.

### UBICACIÓN
Archivo: `src/components/VirtualClassroom.tsx`
Línea aproximada: 137

### INSTRUCCIONES

**1. Abre el archivo:**
```
src/components/VirtualClassroom.tsx
```

**2. Busca esta sección (Ctrl+F: "chatMessages.map"):**
```typescript
if (session.chatMessages && session.chatMessages.length > 0) {
  setChatMessages(session.chatMessages.map(m => ({
    sender: m.sender + (m.role === 'teacher' ? ' (Docente)' : ''),
    text: m.text,
    time: m.time,
    isUser: m.sender === student.displayName
  })));
}
```

**3. Reemplaza CON ESTE CÓDIGO:**
```typescript
if (session.chatMessages && session.chatMessages.length > 0) {
  setChatMessages(prevMessages => {
    // Crear lista de mensajes que ya existen
    const existingIds = new Set(
      prevMessages.map(m => `${m.sender}|${m.text}|${m.time}`)
    );
    
    // Nuevos mensajes = los que están en Firestore pero NO en nuestro estado actual
    const newMessages = (session.chatMessages || [])
      .filter(m => !existingIds.has(`${m.sender + (m.role === 'teacher' ? ' (Docente)' : '')}|${m.text}|${m.time}`))
      .map(m => ({
        sender: m.sender + (m.role === 'teacher' ? ' (Docente)' : ''),
        text: m.text,
        time: m.time,
        isUser: m.sender === student.displayName
      }));
    
    // Retornar todos los mensajes previos + solo los nuevos
    return [...prevMessages, ...newMessages];
  });
}
```

**4. Guarda el archivo (Ctrl+S)**

**5. Verifica:**
- En navegador, abre Console (F12)
- No deberías ver errores
- El chat deberería compilar sin problemas

---

## FIX #2: Agregar Aviso Visual cuando Profesor Desconecta ⏱️ 15 minutos

### PROBLEMA
Cuando el profesor termina la clase, el estudiante ve la pantalla congelada sin saber qué pasó.

### UBICACIÓN
Archivo: `src/components/VirtualClassroom.tsx`
Línea aproximada: 110-120

### INSTRUCCIONES

**1. Abre el archivo:**
```
src/components/VirtualClassroom.tsx
```

**2. Busca la sección de ESTADOS (useState)** - Deberá estar cerca de la línea 100-110:
```typescript
const [isMicActive, setMicActive] = useState(true);
// ... otros estados
```

**3. Agrega estos DOS nuevos estados después de los otros:**
```typescript
const [isTeacherStillConnected, setIsTeacherStillConnected] = useState(true);
const [teacherDisconnectMessage, setTeacherDisconnectMessage] = useState('');
```

**4. Busca el useEffect que suscribe a `subscribeToClassroomSession`** (Ctrl+F: "subscribeToClassroomSession"):
```typescript
useEffect(() => {
  if (!currentCourseObj?.id) return;

  const unsubscribe = subscribeToClassroomSession((session) => {
    if (session.chatMessages && session.chatMessages.length > 0) {
      // ... chat update (el fix que acabas de hacer)
    }
    setClassroomSession(session);  // ← Esta línea debe estar aquí
  }, currentCourseObj.id);

  return unsubscribe;
}, [currentCourseObj?.id]);
```

**5. MODIFICA ese useEffect para agregar la validación. Busca donde dice `setClassroomSession(session);` y ANTES de esa línea, agrega:**
```typescript
// ✅ NUEVO: Detectar cuando profesor desconecta
if (classroomSession?.isLive && !session.isLive) {
  // El profesor estaba en vivo y ahora no está
  setIsTeacherStillConnected(false);
  setTeacherDisconnectMessage('El profesor ha finalizado la clase en vivo.');
  
  // Desconectar automáticamente después de 2 segundos
  setTimeout(() => {
    if (liveKitRoomRef.current) {
      liveKitRoomRef.current.disconnect();
    }
    setIsTeacherStillConnected(true); // Resetear para próxima clase
    
    // Redirigir de vuelta al dashboard
    if (onBackToDashboard) {
      onBackToDashboard();
    }
  }, 2000);
}
```

**6. Ahora busca donde está el JSX que renderiza el video.** Busca `<video` o `teacherLiveVideoRef`. Justo ANTES del elemento que muestra el video, agrega esto:

```typescript
{/* Mostrar aviso si profesor desconectó */}
{!isTeacherStillConnected && (
  <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
    <div className="bg-amber-500 text-white px-8 py-6 rounded-lg shadow-2xl text-center">
      <div className="text-2xl font-bold mb-2">⚠️ Clase Finalizada</div>
      <div className="text-lg">{teacherDisconnectMessage}</div>
      <div className="text-sm mt-4 opacity-75">Serás redirigido en 2 segundos...</div>
    </div>
  </div>
)}
```

**7. Guarda el archivo (Ctrl+S)**

**8. Verifica:**
- En navegador, abre Console (F12)
- No deberías ver errores
- El código deberería compilar sin problemas

---

## FIX #3: Mejorar Conexión a LiveKit con Reintentos ⏱️ 20 minutos

### PROBLEMA
Si LiveKit falla, no hay reintentos automáticos y el estudiante ve "Offline".

### UBICACIÓN
Archivo: `src/components/VirtualClassroom.tsx`
Línea aproximada: 125-150

### INSTRUCCIONES

**1. Abre el archivo:**
```
src/components/VirtualClassroom.tsx
```

**2. Busca el useEffect para LiveKit** (Ctrl+F: "createLiveKitSession"):
```typescript
useEffect(() => {
  if (!currentCourseObj?.id || !classroomSession?.isLive) {
    if (liveKitRoomRef.current) {
      liveKitRoomRef.current.disconnect();
      liveKitRoomRef.current = null;
    }
    return;
  }

  createLiveKitSession({
    roomName,
    participantName: student.displayName,
    // ...
  }).then(({ room }) => {
    liveKitRoomRef.current = room;
    setLiveKitConnected(true);
  })
  .catch((error) => {
    console.warn('LiveKit student connection error:', error);
    setLiveKitConnected(false);
  });
}, [/* dependencies */]);
```

**3. Reemplaza TODO ese useEffect con este código mejorado:**
```typescript
useEffect(() => {
  if (!currentCourseObj?.id || !classroomSession?.isLive) {
    if (liveKitRoomRef.current) {
      liveKitRoomRef.current.disconnect();
      liveKitRoomRef.current = null;
    }
    setLiveKitConnected(false);
    return;
  }

  let isMounted = true;
  let retryCount = 0;
  const maxRetries = 3;
  const retryDelayMs = 2000; // 2 segundos entre reintentos

  const attemptConnection = async () => {
    if (!isMounted) return;

    try {
      console.log(`LiveKit connection attempt ${retryCount + 1}/${maxRetries}...`);
      
      const { room } = await createLiveKitSession({
        roomName: `pca-course-${currentCourseObj.id}`,
        participantName: `student-${student.displayName}`,
        participantIdentity: `student-${student.uid}`,
        role: 'student'
      });

      if (isMounted) {
        liveKitRoomRef.current = room;
        setLiveKitConnected(true);
        console.log('✅ LiveKit connected successfully');
        retryCount = 0; // Reset counter on success
      }
    } catch (error) {
      if (!isMounted) return;

      console.warn(`❌ LiveKit connection failed (attempt ${retryCount + 1}):`, error);

      if (retryCount < maxRetries) {
        retryCount++;
        // Esperar antes de reintentar
        setTimeout(attemptConnection, retryDelayMs);
      } else {
        // Ya no hay más reintentos
        setLiveKitConnected(false);
        console.error('❌ Failed to connect to LiveKit after 3 attempts');
      }
    }
  };

  attemptConnection();

  return () => {
    isMounted = false;
    if (liveKitRoomRef.current) {
      liveKitRoomRef.current.disconnect();
      liveKitRoomRef.current = null;
      setLiveKitConnected(false);
    }
  };
}, [currentCourseObj?.id, classroomSession?.isLive, student.displayName, student.uid]);
```

**4. Guarda el archivo (Ctrl+S)**

**5. Verifica:**
- En navegador, abre Console (F12)
- Deberías ver logs como "LiveKit connection attempt 1/3..."
- Si falla, deberías ver reintentos automáticos

---

## MEJORA #1: Mostrar Contador de Estudiantes en TeacherDashboard ⏱️ 5 minutos

### UBICACIÓN
Archivo: `src/components/teacher/TeacherDashboard.tsx`
Línea aproximada: 1200+ (en la sección de "classroom")

### INSTRUCCIONES

**1. Abre el archivo:**
```
src/components/teacher/TeacherDashboard.tsx
```

**2. Busca donde dice "Transmitiendo en directo"** (Ctrl+F: "Transmitiendo en directo"):
```typescript
{isLiveActive ? (
  `Transmitiendo en directo para los alumnos inscritos de ${courses.find(c => c.id === selectedLiveCourseId)?.title || 'este curso'}.` 
) : (
  'Haz clic en iniciar...'
)}
```

**3. Justo DESPUÉS de ese texto, agrega:**
```typescript
{isLiveActive && (
  <div className="text-xs text-cyan-300 font-semibold mt-2">
    👥 {classroomSession?.viewerCount || 1} estudiante(s) conectado(s)
  </div>
)}
```

**4. Guarda (Ctrl+S)**

**5. Verifica:**
- En TeacherDashboard, cuando esté en "classroom" y isLiveActive=true
- Deberías ver el contador de estudiantes

---

## ✅ VERIFICACIÓN FINAL

Después de hacer estos 3 fixes, verifica:

**En TeacherDashboard:**
- [ ] Puede iniciar clase
- [ ] Ve el contador de estudiantes
- [ ] Puede escribir en el chat

**En VirtualClassroom (Estudiante):**
- [ ] Recibe todos los mensajes del chat sin perder ninguno
- [ ] Si profesor termina clase, ve aviso visual
- [ ] Si LiveKit falla, intenta reconectar automáticamente

---

## 🐛 SI ALGO NO COMPILA

Si al guardar ves errores, verifica:

1. **¿Hay puntos y comas faltantes?**
   - Busca líneas rojas en el editor
   - Agrega `;` al final si falta

2. **¿Hay paréntesis desbalanceados?**
   - Usa Ctrl+Shift+P y busca "Format Document"
   - Esto auto-formatea el código

3. **¿Hay variables no definidas?**
   - Verifica que `classroomSession` está disponible en el scope
   - Verifica que `onBackToDashboard` está en las props

4. **¿El componente no renderiza?**
   - Ve a Console (F12)
   - Busca mensajes rojo
   - Copia el error y búscalo en el código

---

## 📞 AYUDA

Si necesitas ayuda, intenta:

1. Limpiar cache: Ctrl+Shift+Delete en el navegador
2. Reiniciar dev server: Cierra y reabre `npm run dev`
3. Ver los logs del terminal donde corre `npm run dev`
4. Verificar Console del navegador (F12 → Console tab)

¡Listo! Después de estos cambios, deberías tener clases en vivo funcionales. 🚀
