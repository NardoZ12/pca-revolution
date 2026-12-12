import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut as fbSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
  connectAuthEmulator
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  updateDoc, 
  collection, 
  serverTimestamp,
  connectFirestoreEmulator
} from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { resolveFirebaseConfig } from './firebaseConfig';

// Initialize Firebase App
declare const __PCA_VERCEL_PREVIEW__: boolean;
const selectedConfig = resolveFirebaseConfig(
  firebaseConfig,
  import.meta.env?.VITE_FIREBASE_CONFIG_JSON,
  typeof __PCA_VERCEL_PREVIEW__ !== 'undefined' && __PCA_VERCEL_PREVIEW__,
);
const app = !getApps().length ? initializeApp(selectedConfig) : getApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

if (import.meta.env?.DEV === true && import.meta.env?.VITE_USE_FIREBASE_EMULATORS === 'true') {
  const proxyEnabled = import.meta.env?.VITE_FIREBASE_EMULATOR_PROXY === 'true';
  const emulatorHost = proxyEnabled ? window.location.hostname : '127.0.0.1';
  const emulatorPort = proxyEnabled ? Number(window.location.port) : undefined;
  const emulatorOrigin = proxyEnabled
    ? `${window.location.protocol}//${window.location.host}`
    : 'http://127.0.0.1';
  connectAuthEmulator(auth, `${emulatorOrigin}${proxyEnabled ? '' : ':9099'}`, { disableWarnings: true });
  connectFirestoreEmulator(db, emulatorHost, emulatorPort || 8189);
  connectStorageEmulator(storage, emulatorHost, emulatorPort || 9199);
  console.info('Firebase está conectado a los emuladores locales.');
}

export interface StudentProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'student' | 'instructor' | 'admin';
  plan: 'free_trial' | 'mensual' | 'anual' | 'corporativo';
  trialStartDate?: string;
  trialExpiresAt?: string;
  enrolledCourses: string[];
  pendingCourseId?: string;
  attendanceRate: number;
  averageGrade: number;
  completedLessons: string[];
  completedExams: number;
  avatarUrl?: string;
  phone?: string;
  documentId?: string;
  address?: string;
  birthDate?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  emergencyRelation?: string;
  createdAt?: any;
  lastLogin?: any;
}

type EditableStudentProfile = Pick<StudentProfile, 'uid'> & Partial<Pick<StudentProfile,
  'displayName' | 'avatarUrl' | 'phone' | 'documentId' | 'address' | 'birthDate' |
  'emergencyContact' | 'emergencyPhone' | 'emergencyRelation'
>>;

export const updateStudentProfile = async (profile: EditableStudentProfile): Promise<void> => {
  if (!auth.currentUser || auth.currentUser.uid !== profile.uid) {
    throw new Error('La sesión no coincide con el perfil que se intenta actualizar.');
  }
  const { uid, displayName, avatarUrl, phone, documentId, address, birthDate,
    emergencyContact, emergencyPhone, emergencyRelation } = profile;
  const data = Object.fromEntries(
    Object.entries({
      displayName, avatarUrl, phone, documentId, address, birthDate,
      emergencyContact, emergencyPhone, emergencyRelation,
    }).filter(([, value]) => value !== undefined)
  );
  await updateDoc(doc(db, 'students', uid), { ...data, updatedAt: serverTimestamp() });
};

export const saveStudentProfile = async (profile: Partial<StudentProfile> & { uid: string }): Promise<void> => {
  const data = Object.fromEntries(
    Object.entries(profile).filter(([, value]) => value !== undefined)
  );
  await setDoc(doc(db, 'students', profile.uid), {
    ...data,
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

export const getStudentProfile = async (uid: string): Promise<StudentProfile | null> => {
  const snap = await getDoc(doc(db, 'students', uid));
  return snap.exists() ? snap.data() as StudentProfile : null;
};

// ==========================================
// INSTRUCTOR & TEACHER FIRESTORE PERSISTENCE
// ==========================================
export interface StoredTeacherAccount {
  uid: string;
  email: string;
  displayName: string;
  specialty: string;
  bio: string;
  avatarUrl?: string;
  phone: string;
  payoutMethod: 'bank_transfer' | 'paypal';
  paypalEmail?: string;
  isVerified: boolean;
  role: 'teacher';
  activeCoursesCount: number;
  totalStudents: number;
  rating: number;
  createdAt?: any;
}

export const saveInstructorProfileToFirestore = async (profile: StoredTeacherAccount): Promise<void> => {
  const safeDocId = profile.email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  const teacherRef = doc(db, 'teachers', safeDocId);
  await setDoc(teacherRef, {
    ...profile,
    email: profile.email.trim().toLowerCase(),
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

export const getInstructorProfileFromFirestore = async (email: string): Promise<StoredTeacherAccount | null> => {
  const cleanEmail = email.trim().toLowerCase();
  const safeDocId = cleanEmail.replace(/[^a-z0-9]/g, '_');
  const snap = await getDoc(doc(db, 'teachers', safeDocId));
  if (!snap.exists()) return null;
  const profile = snap.data() as StoredTeacherAccount;
  if (profile.email?.trim().toLowerCase() !== cleanEmail) {
    throw new Error('El perfil docente no coincide con el correo autenticado.');
  }
  return profile;
};

export {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  fbSignOut,
  onAuthStateChanged,
  type FirebaseUser
};

