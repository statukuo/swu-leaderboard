import type { CardLocale } from '@swu/shared';

/** Card names and text follow the browser language: Spanish for "es-*", English otherwise. */
export function useCardLocale(): CardLocale {
  const language = typeof navigator === 'undefined' ? 'en' : navigator.language;
  return language.toLowerCase().startsWith('es') ? 'es' : 'en';
}
