import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import type { Role } from '@swu/shared';
import { useAuth } from '../hooks/useAuth';

export function RequireAuth({ role, children }: { role?: Role; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return <>{children}</>;
}
