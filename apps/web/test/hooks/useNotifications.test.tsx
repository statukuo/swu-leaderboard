import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useNotifications } from '../../src/hooks/useNotifications';

describe('useNotifications', () => {
  it('fails loudly outside NotificationsProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useNotifications())).toThrow(
      'useNotifications must be used inside NotificationsProvider',
    );
  });
});
