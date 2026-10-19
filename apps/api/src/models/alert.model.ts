import type { Alert as PublicAlert, AlertType } from '@swu/shared';

export interface Alert {
  id: string;
  type: AlertType;
  userId: string;
  otherUserId: string | null;
  count: number;
  windowHours: number;
  createdAt: Date;
  updatedAt: Date;
  dismissedAt: Date | null;
  dismissedBy: string | null;
}

/** An alert with the current display names of the players involved. */
export interface AlertWithNames extends Alert {
  userName: string;
  otherUserName: string | null;
  dismissedByName: string | null;
}

export function toPublicAlert(alert: AlertWithNames): PublicAlert {
  return {
    id: alert.id,
    type: alert.type,
    player: { id: alert.userId, displayName: alert.userName },
    otherPlayer:
      alert.otherUserId && alert.otherUserName ? { id: alert.otherUserId, displayName: alert.otherUserName } : null,
    count: alert.count,
    windowHours: alert.windowHours,
    createdAt: alert.createdAt.toISOString(),
    updatedAt: alert.updatedAt.toISOString(),
    dismissedAt: alert.dismissedAt?.toISOString() ?? null,
    dismissedBy:
      alert.dismissedBy && alert.dismissedByName ? { id: alert.dismissedBy, displayName: alert.dismissedByName } : null,
  };
}
