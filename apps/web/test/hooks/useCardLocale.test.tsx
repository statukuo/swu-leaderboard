import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCardLocale } from '../../src/hooks/useCardLocale';

describe('useCardLocale', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['es', 'es'],
    ['es-AR', 'es'],
    ['ES-es', 'es'],
    ['en-US', 'en'],
    ['fr-FR', 'en'],
  ])('maps %s to %s', (language, expected) => {
    vi.stubGlobal('navigator', { language });
    expect(renderHook(() => useCardLocale()).result.current).toBe(expected);
  });
});
