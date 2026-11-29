interface ImportMetaEnv {
  readonly VITE_ENABLE_VERIFIED_ENROLLMENTS?: string;
  readonly VITE_ENABLE_STUDY_PROGRESS_SYNC?: string;
  readonly VITE_ENABLE_COURSE_WRITES?: string;
  readonly VITE_ENABLE_PAYPAL_SUBSCRIPTIONS?: string;
  readonly VITE_PAYPAL_CLIENT_ID?: string;
  readonly VITE_FIREBASE_CONFIG_JSON?: string;
  readonly VERCEL_ENV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css';
