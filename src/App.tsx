import { AlertCircle } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { LearnMoreModal } from './components/LearnMoreModal';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { TermsOfUseModal } from './components/TermsOfUseModal';
import { UserLoginScreen } from './components/UserLoginScreen';
import { logoutSubscriberSession } from './lib/firestoreRepo';
import type { PlaybackSessionPayload } from './types';

const StreamingApp = lazy(() =>
  import('./components/StreamingApp').then((m) => ({ default: m.StreamingApp }))
);
const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);

function ScreenFallback() {
  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-200 flex items-center justify-center p-6 text-sm">
      Carregando...
    </div>
  );
}

type AppMode = 'user-login' | 'streaming' | 'admin-login' | 'admin-panel' | 'privacy' | 'terms' | 'learn-more';

function getInitialAppMode(): AppMode {
  if (typeof window !== 'undefined') {
    const p = window.location.pathname.toLowerCase();
    const h = window.location.hash.toLowerCase();
    if (p === '/privacidade' || p === '/privacy' || h === '#/privacidade') {
      return 'privacy';
    }
    if (p === '/termos' || p === '/terms' || h === '#/termos') {
      return 'terms';
    }
    if (p === '/saiba-mais' || p === '/about' || h === '#/saiba-mais') {
      return 'learn-more';
    }
  }
  return 'user-login';
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(getInitialAppMode);
  const [subscriberSession, setSubscriberSession] = useState<PlaybackSessionPayload | null>(null);
  const [adminSession, setAdminSession] = useState<{ adminUsername: string } | null>(null);
  const [sessionBanner, setSessionBanner] = useState<string | null>(null);

  const handleUserLogout = async () => {
    if (subscriberSession) {
      logoutSubscriberSession(subscriberSession.user.id, subscriberSession.sessionId).catch(() => {});
    }
    setSubscriberSession(null);
    setMode('user-login');
  };

  const handleAdminLogout = async () => {
    setAdminSession(null);
    setMode('admin-login');
  };

  if (mode === 'privacy') {
    return (
      <PrivacyPolicyModal
        fullPage
        onClose={() => {
          if (typeof window !== 'undefined' && window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/');
          }
          setMode(subscriberSession ? 'streaming' : 'user-login');
        }}
      />
    );
  }

  if (mode === 'terms') {
    return (
      <TermsOfUseModal
        fullPage
        onClose={() => {
          if (typeof window !== 'undefined' && window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/');
          }
          setMode(subscriberSession ? 'streaming' : 'user-login');
        }}
      />
    );
  }

  if (mode === 'learn-more') {
    return (
      <LearnMoreModal
        fullPage
        onClose={() => {
          if (typeof window !== 'undefined' && window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/');
          }
          setMode(subscriberSession ? 'streaming' : 'user-login');
        }}
      />
    );
  }

  if (mode === 'streaming' && subscriberSession) {
    return (
      <Suspense fallback={<ScreenFallback />}>
        <StreamingApp
          session={subscriberSession}
          onSessionExpired={(reason) => {
            setSubscriberSession(null);
            setSessionBanner(reason);
            setMode('user-login');
          }}
          onLogout={handleUserLogout}
        />
      </Suspense>
    );
  }

  if (mode === 'admin-panel' && adminSession) {
    return (
      <Suspense fallback={<ScreenFallback />}>
        <AdminPanel
          adminUsername={adminSession.adminUsername}
          onLogout={handleAdminLogout}
          onGoToTvApp={() => setMode(subscriberSession ? 'streaming' : 'user-login')}
        />
      </Suspense>
    );
  }

  if (mode === 'admin-login') {
    return (
      <AdminLoginScreen
        onSuccess={(adminUsername) => {
          setAdminSession({ adminUsername });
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
        onOpenAdmin={() => setMode(adminSession ? 'admin-panel' : 'admin-login')}
      />
    </>
  );
}
