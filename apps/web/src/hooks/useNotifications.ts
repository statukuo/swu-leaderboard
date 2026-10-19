import { useContext } from 'react';
import { NotificationsContext, type NotificationsState } from '../context/NotificationsContext';

export function useNotifications(): NotificationsState {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationsProvider');
  return ctx;
}
