import { useEffect, useState } from 'react';
import { Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import BottomNav from './components/BottomNav';
import Splash from './components/Splash';
import OfflineBar from './components/OfflineBar';
import InstallPrompt from './components/InstallPrompt';
import { useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import PostTask from './pages/client/PostTask';
import ClientDashboard from './pages/client/ClientDashboard';
import TodayTasks from './pages/travailleur/TodayTasks';
import TaskDetail from './pages/travailleur/TaskDetail';
import MyApplications from './pages/travailleur/MyApplications';
import Profile from './pages/travailleur/Profile';
import Portefeuille from './pages/Portefeuille';
import AdminDashboard from './pages/admin/AdminDashboard';
import Conversation from './pages/Conversation';
import Notifications from './pages/Notifications';
import Profil from './pages/Profil';

export default function App() {
  const { user } = useAuth();
  // Splash seulement à la première visite de la session (pas à chaque rechargement).
  const [splash, setSplash] = useState(() =>
    sessionStorage.getItem('splashSeen') ? 'done' : 'show'
  );

  useEffect(() => {
    if (splash !== 'show') return;
    sessionStorage.setItem('splashSeen', '1');
    const t1 = setTimeout(() => setSplash('leaving'), 1600);
    const t2 = setTimeout(() => setSplash('done'), 2200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [splash]);

  return (
    <div className="flex min-h-screen flex-col">
      {splash !== 'done' && <Splash leaving={splash === 'leaving'} />}
      <Navbar />
      <OfflineBar />
      <main className={`relative flex-1 ${user ? 'pb-20 md:pb-0' : ''}`}>
        <div className="pointer-events-none absolute inset-0 bg-grid-light opacity-60" aria-hidden />
        <div className="relative">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/connexion" element={<Login />} />
            <Route path="/inscription" element={<Register />} />

            <Route
              path="/client/poster"
              element={
                <ProtectedRoute roles={['client']}>
                  <PostTask />
                </ProtectedRoute>
              }
            />
            <Route
              path="/client/tableau"
              element={
                <ProtectedRoute roles={['client']}>
                  <ClientDashboard />
                </ProtectedRoute>
              }
            />

            <Route
              path="/travailleur/taches"
              element={
                <ProtectedRoute roles={['travailleur']}>
                  <TodayTasks />
                </ProtectedRoute>
              }
            />
            <Route
              path="/travailleur/taches/:id"
              element={
                <ProtectedRoute roles={['travailleur']}>
                  <TaskDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/travailleur/candidatures"
              element={
                <ProtectedRoute roles={['travailleur']}>
                  <MyApplications />
                </ProtectedRoute>
              }
            />
            <Route
              path="/travailleur/profil"
              element={
                <ProtectedRoute roles={['travailleur']}>
                  <Profile />
                </ProtectedRoute>
              }
            />

            <Route
              path="/conversation/:tacheId"
              element={
                <ProtectedRoute roles={['client', 'travailleur']}>
                  <Conversation />
                </ProtectedRoute>
              }
            />

            <Route
              path="/portefeuille"
              element={
                <ProtectedRoute roles={['client', 'travailleur']}>
                  <Portefeuille />
                </ProtectedRoute>
              }
            />

            <Route
              path="/profil"
              element={
                <ProtectedRoute roles={['client', 'travailleur']}>
                  <Profil />
                </ProtectedRoute>
              }
            />

            <Route
              path="/notifications"
              element={
                <ProtectedRoute roles={['client', 'travailleur', 'admin']}>
                  <Notifications />
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Home />} />
          </Routes>
        </div>
      </main>

      <BottomNav />
      <InstallPrompt />

      <footer className="border-t border-outline-variant dark:border-ink-600 bg-surface-container-lowest dark:bg-ink-800">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-slate-500 dark:text-slate-400 sm:flex-row">
          <p>
            © {new Date().getFullYear()}{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">Job du Jour</span> — Yaoundé, Cameroun
          </p>
          <p className="font-mono uppercase tracking-wider">
            Paiement : <span className="text-slate-700 dark:text-slate-300">Espèces</span> ·{' '}
            <span className="text-slate-700 dark:text-slate-300">Orange Money</span> ·{' '}
            <span className="text-slate-700 dark:text-slate-300">MTN MoMo</span>
          </p>
        </div>
      </footer>
    </div>
  );
}