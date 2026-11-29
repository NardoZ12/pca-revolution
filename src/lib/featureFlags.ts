export function isFeatureEnabled(value: string | undefined): boolean {
  return value?.trim() === 'true';
}
