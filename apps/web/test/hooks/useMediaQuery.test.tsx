import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { COLLAPSED_NAV, SMALL_SCREEN, useMediaQuery } from '../../src/hooks/useMediaQuery';
import { mockMediaQuery } from '../support/utils';

describe('useMediaQuery', () => {
  it('reports whether the query matches', () => {
    mockMediaQuery((q) => q === SMALL_SCREEN);
    expect(renderHook(() => useMediaQuery(SMALL_SCREEN)).result.current).toBe(true);
    expect(renderHook(() => useMediaQuery(COLLAPSED_NAV)).result.current).toBe(false);
  });

  it('updates when the screen changes', () => {
    const resize = mockMediaQuery(false);
    const { result } = renderHook(() => useMediaQuery(SMALL_SCREEN));
    expect(result.current).toBe(false);
    act(() => resize(true));
    expect(result.current).toBe(true);
  });

  it('stops listening when unmounted', () => {
    const removed = vi.fn();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: removed }));
    renderHook(() => useMediaQuery(SMALL_SCREEN)).unmount();
    expect(removed).toHaveBeenCalled();
  });

  it('is false where matchMedia does not exist', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(renderHook(() => useMediaQuery(SMALL_SCREEN)).result.current).toBe(false);
  });
});
