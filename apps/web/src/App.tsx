import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { useAuth } from './hooks/useAuth';
import { NotificationsProvider } from './context/NotificationsContext';
import { NotificationsPage } from './pages/NotificationsPage';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { AdminSeasonsPage } from './pages/AdminSeasonsPage';
import { AdminMatchesPage } from './pages/AdminMatchesPage';
import { AdminAlertsPage } from './pages/AdminAlertsPage';
import { AdminCardsPage } from './pages/AdminCardsPage';
import { AdminMetaPage } from './pages/AdminMetaPage';
import { MatchesPage } from './pages/MatchesPage';
import { HomePage } from './pages/HomePage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

export function App() {
  const { user, loading } = useAuth();
  if (loading) return null;

  return (
    <NotificationsProvider>
      <Routes>
      <Route element={<Layout />}>
        <Route index element={user ? <HomePage /> : <LandingPage />} />
        <Route path="login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route path="register" element={user ? <Navigate to="/" replace /> : <RegisterPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route
          path="account"
          element={
            <RequireAuth>
              <AccountPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin"
          element={
            <RequireAuth role="admin">
              <AdminPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/seasons"
          element={
            <RequireAuth role="admin">
              <AdminSeasonsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/matches"
          element={
            <RequireAuth role="admin">
              <AdminMatchesPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/alerts"
          element={
            <RequireAuth role="admin">
              <AdminAlertsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/meta"
          element={
            <RequireAuth role="admin">
              <AdminMetaPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/cards"
          element={
            <RequireAuth role="admin">
              <AdminCardsPage />
            </RequireAuth>
          }
        />
        <Route
          path="matches"
          element={
            <RequireAuth>
              <MatchesPage />
            </RequireAuth>
          }
        />
        <Route
          path="notifications"
          element={
            <RequireAuth>
              <NotificationsPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      </Routes>
    </NotificationsProvider>
  );
}
