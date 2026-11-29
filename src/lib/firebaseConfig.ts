import type { FirebaseOptions } from 'firebase/app';

export function resolveFirebaseConfig(
  defaultConfig: FirebaseOptions,
  override: string | undefined,
  requireIsolation: boolean,
): FirebaseOptions {
  if (!override) {
    if (requireIsolation) throw new Error('La vista previa requiere un proyecto Firebase aislado.');
    return defaultConfig;
  }

  const parsed: unknown = JSON.parse(override);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('La configuración de Firebase no es válida.');
  }
  const config = parsed as Record<string, unknown>;
  for (const key of ['projectId', 'apiKey', 'appId', 'authDomain']) {
    if (typeof config[key] !== 'string' || !config[key].trim()) {
      throw new Error(`Falta ${key} en la configuración de Firebase.`);
    }
  }
  if (requireIsolation && config.projectId === defaultConfig.projectId) {
    throw new Error('La vista previa no puede usar el proyecto Firebase de producción.');
  }
  return config as FirebaseOptions;
}
