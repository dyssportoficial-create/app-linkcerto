import { AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { AdminPanel } from './components/AdminPanel';
import { StreamingApp } from './components/StreamingApp';
import { UserLoginScreen } from './components/UserLoginScreen';
import type { PlaybackSessionPayload } from './types';

type AppMode = 'user-login' | 'streaming' | 'admin-login' | 'admin-panel';

export default function App() {
  const [mode, setMode] = useState<AppMode>('user-login');
  const [subscriberSession, setSubscriberSession] = useState<PlaybackSessionPayload | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [sessionBanner, setSessionBanner] = useState<string | null>(null);

  const handleUserLogout = async () => {
    if (subscriberSession) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${subscriberSession.token}` },
      }).catch(() => {});
    }
    setSubscriberSession(null);
    setMode('user-login');
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
    setMode('admin-login');
  };

  if (mode === 'streaming' && subscriberSession) {
    return (
      <StreamingApp
        session={subscriberSession}
        onSessionExpired={(reason) => {
          setSubscriberSession(null);
          setSessionBanner(reason);
          setMode('user-login');
        }}
        onLogout={handleUserLogout}
      />
    );
  }

  if (mode === 'admin-panel' && adminToken) {
    return (
      <AdminPanel
        token={adminToken}
        onLogout={handleAdminLogout}
        onGoToTvApp={() => setMode(subscriberSession ? 'streaming' : 'user-login')}
      />
    );
  }

  if (mode === 'admin-login') {
    return (
      <AdminLoginScreen
        onSuccess={(token) => {
          setAdminToken(token);
          setMode('admin-panel');
        }}
        onBackToApp={() => setMode(subscriberSession ? 'streaming' : 'user-login')}
      />
    );
  }

  return (
    <>
      {sessionBanner && (
        <div className="bg-red-950 border-b border-red-700 px-6 py-3 flex items-center justify-between gap-4 text-xs text-red-100">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{sessionBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSessionBanner(null)}
            className="font-semibold underline"
          >
            Dispensar
          </button>
        </div>
      )}
      <UserLoginScreen
        onLoginSuccess={(payload) => {
          setSessionBanner(null);
          setSubscriberSession(payload);
          setMode('streaming');
        }}
        onOpenAdmin={() => setMode(adminToken ? 'admin-panel' : 'admin-login')}
      />
    </>
  );
}
