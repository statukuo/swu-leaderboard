import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Notification } from '@swu/shared';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';

const POLL_MS = 60_000;

export interface NotificationsState {
  notifications: Notification[];
  /** Reloads now, e.g. after confirming a match. */
  refresh: () => Promise<void>;
}

export const NotificationsContext = createContext<NotificationsState | null>(null);

/** Loads the logged-in user's notifications and keeps them fresh. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const refresh = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }
    try {
      setNotifications((await api.listNotifications()).notifications);
    } catch {
      // Keep the last list; the next poll tries again.
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    if (!user) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, user]);

  const value = useMemo(() => ({ notifications, refresh }), [notifications, refresh]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
