import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { auth, firebaseProjectId, googleProvider } from '../firebase';

interface FirebaseContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  authError: string | null;
  authErrorCode: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOutFirebase: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function extractFirebaseErrorCode(err: unknown): string | null {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const raw = String((err as { code?: unknown }).code || '').trim();
    return raw || null;
  }
  return null;
}

function formatFirebaseAuthError(err: unknown): string {
  const code = extractFirebaseErrorCode(err) || '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domínio "${hostname}" não autorizado no Firebase Authentication. Acesse Firebase Console > Authentication > Settings > Authorized domains (projeto ${firebaseProjectId}) e adicione "${hostname}".`;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login Google cancelado antes da conclusão.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente novamente.';
    case 'auth/network-request-failed':
      return 'Falha de rede ao conectar com o Firebase. Verifique sua conexão e tente novamente.';
    case 'auth/operation-not-allowed':
      return 'Provedor Google não habilitado no Firebase Authentication deste projeto.';
    case 'auth/invalid-api-key':
      return 'Chave de API do Firebase inválida nas configurações de deploy.';
    default:
      return err instanceof Error ? err.message : 'Falha na autenticação Google.';
  }
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getRedirectResult(auth)
      .then((result) => {
        if (active && result?.user) {
          setFirebaseUser(result.user);
          setAuthError(null);
          setAuthErrorCode(null);
        }
      })
      .catch((err) => {
        if (active) {
          setAuthErrorCode(extractFirebaseErrorCode(err));
          setAuthError(formatFirebaseAuthError(err));
        }
      });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setFirebaseUser(cred.user);
      return cred.user;
    } catch (err) {
      const code = extractFirebaseErrorCode(err) || '';
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (code === 'auth/popup-blocked' && !isInIframe) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return null;
        } catch (redirectErr) {
          setAuthErrorCode(extractFirebaseErrorCode(redirectErr));
          setAuthError(formatFirebaseAuthError(redirectErr));
          return null;
        }
      }
      setAuthErrorCode(code || null);
      setAuthError(formatFirebaseAuthError(err));
      return null;
    }
  }, []);

  const signOutFirebase = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authReady,
        authError,
        authErrorCode,
        signInWithGoogle,
        signOutFirebase,
        getIdToken,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase deve ser usado dentro de FirebaseProvider.');
  }
  return ctx;
}
