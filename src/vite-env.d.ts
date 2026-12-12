interface ImportMetaEnv {
  readonly DEV?: boolean;
  readonly VITE_ENABLE_VERIFIED_ENROLLMENTS?: string;
  readonly VITE_ENABLE_STUDY_PROGRESS_SYNC?: string;
  readonly VITE_ENABLE_COURSE_WRITES?: string;
  readonly VITE_ENABLE_PAYPAL_SUBSCRIPTIONS?: string;
  readonly VITE_PAYPAL_CLIENT_ID?: string;
  readonly VITE_FIREBASE_CONFIG_JSON?: string;
  readonly VITE_FIREBASE_EMULATOR_PROXY?: string;
  readonly VITE_USE_FIREBASE_EMULATORS?: string;
  readonly VERCEL_ENV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css';
