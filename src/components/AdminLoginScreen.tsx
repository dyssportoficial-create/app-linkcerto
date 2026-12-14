import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { firebaseProjectId } from '../firebase';
import {
  fetchAdminEnvStatus,
  fetchAdminSecurityConfig,
  setupAdminSecurityConfig,
  verifyAdminCredentials,
  type AdminSecurityConfig,
} from '../lib/firestoreRepo';
import { BrandMark } from './BrandMark';
import { useFirebase } from './FirebaseProvider';

interface AdminLoginScreenProps {
  onSuccess: (adminUsername: string) => void;
  onBackToApp: () => void;
}

const AUTHORIZED_ADMIN_EMAIL = 'dyssportoficial@gmail.com';

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  onSuccess,
  onBackToApp,
}) => {
  const { firebaseUser, authReady, authError, authErrorCode, signInWithGoogle, signOutFirebase } =
    useFirebase();

  const [config, setConfig] = useState<AdminSecurityConfig | null>(null);
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [envOverride, setEnvOverride] = useState(false);
  const [redefineMode, setRedefineMode] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [domainCopied, setDomainCopied] = useState(false);

  const isAuthorizedGoogleAccount =
    Boolean(firebaseUser?.email) &&
    firebaseUser?.email?.toLowerCase() === AUTHORIZED_ADMIN_EMAIL;

  useEffect(() => {
    let cancelled = false;
    if (!authReady || !isAuthorizedGoogleAccount) {
      setSetupRequired(null);
      setConfig(null);
      setEnvOverride(false);
      setRedefineMode(false);
      return;
    }

    Promise.all([fetchAdminSecurityConfig(), fetchAdminEnvStatus()])
      .then(([cfg, envStatus]) => {
        if (cancelled) return;
        setConfig(cfg);
        setEnvOverride(envStatus.envConfigured);
        setSetupRequired(!envStatus.envConfigured && cfg === null);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Falha ao consultar Firestore.');
        setSetupRequired(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, isAuthorizedGoogleAccount]);

  const isConfiguring = Boolean(setupRequired || redefineMode);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!username.trim()) {
      setErrorMsg('Informe o usuário / CPF autorizado do administrador.');
      return;
    }

    if (isConfiguring && password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }

    setLoading(true);
    try {
      if (isConfiguring) {
        const res = await setupAdminSecurityConfig(username.trim(), password);
        onSuccess(res.adminUsername);
      } else {
        const adminUsername = await verifyAdminCredentials(username.trim(), password, config);
        onSuccess(adminUsername);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na autenticação administrativa.');
    } finally {
      setLoading(false);
    }
  };

  const activeError = errorMsg || authError;
  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isUnauthorizedDomainError = authErrorCode === 'auth/unauthorized-domain' && !errorMsg;
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`;

  const handleCopyHostname = async () => {
    if (!currentHostname) return;
    try {
      await navigator.clipboard.writeText(currentHostname);
      setDomainCopied(true);
      setTimeout(() => setDomainCopied(false), 2500);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-6 px-6 py-5 border-b border-[#112340]">
        <BrandMark />
        <button
          type="button"
          onClick={onBackToApp}
          className="flex items-center gap-2 rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#F97316] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar ao App de TV</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-[#0A162B] border border-[#183159] p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#112A4F] border border-[#1E447A] text-[#F97316]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                {redefineMode
                  ? 'Redefinir Credenciais Admin'
                  : setupRequired
                  ? 'Configurar Administrador'
                  : 'Painel Administrativo'}
              </h1>
              <p className="text-xs text-slate-400">
                {isConfiguring
                  ? 'Defina o identificador exclusivo e a senha mestre no Firestore.'
                  : 'Acesso restrito exclusivamente ao administrador autorizado.'}
              </p>
            </div>
          </div>

          {activeError && (
            <div className="mb-4 flex flex-col gap-2.5 rounded-xl bg-red-950/60 border border-red-700/60 p-3.5 text-xs text-red-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
              {isUnauthorizedDomainError && currentHostname && (
                <div className="mt-1 flex flex-col gap-2 rounded-lg bg-[#060D1A]/80 border border-red-800/60 p-3 text-[11px] text-slate-200">
                  <p className="text-slate-300 leading-relaxed">
                    Por segurança do Firebase, domínios externos de publicação precisam ser adicionados manualmente pelo proprietário do projeto no console:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyHostname()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#112A4F] border border-[#224A87] px-2.5 py-1.5 font-mono-tabular text-[11px] text-white hover:border-[#F97316] transition-colors"
                    >
                      {domainCopied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-slate-300" />
                      )}
                      <span>{domainCopied ? 'Copiado!' : `Copiar: ${currentHostname}`}</span>
                    </button>
                    <a
                      href={firebaseAuthSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#F97316] px-2.5 py-1.5 font-semibold text-[11px] text-white hover:bg-[#EA580C] transition-colors"
                    >
                      <span>Abrir Firebase Console</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              )}
              {isAuthorizedGoogleAccount && !isConfiguring && !envOverride && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setPassword('');
                    setConfirmPassword('');
                    setRedefineMode(true);
                  }}
                  className="self-start rounded-md bg-[#F97316] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#EA580C] transition-colors"
                >
                  Definir novo usuário e senha agora
                </button>
              )}
            </div>
          )}

          {!authReady ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Verificando autenticação Firebase...
            </div>
          ) : !firebaseUser ? (
            <div className="mt-4 flex flex-col gap-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Conecte a conta Google administrativa autorizada (<span className="font-mono-tabular text-white">{AUTHORIZED_ADMIN_EMAIL}</span>) para liberar o acesso ao banco de dados Firestore.
              </p>
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="rounded-lg bg-[#F97316] px-6 py-3 text-sm font-semibold text-white hover:bg-[#EA580C] transition-colors"
              >
                Conectar com Google
              </button>
            </div>
          ) : !isAuthorizedGoogleAccount ? (
            <div className="mt-4 flex flex-col gap-4">
              <div className="rounded-xl bg-[#102547] border border-[#224A87] p-4 text-xs text-slate-200 leading-relaxed">
                Conta conectada: <span className="font-mono-tabular text-white">{firebaseUser.email}</span>.
                <br />
                Apenas a conta administrativa autorizada pode gerenciar o painel no Firestore.
              </div>
              <button
                type="button"
                onClick={async () => {
                  await signOutFirebase();
                  await signInWithGoogle();
                }}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#F97316] px-5 py-3 text-xs font-semibold text-white hover:bg-[#EA580C]"
              >
                <LogOut className="h-4 w-4" />
                <span>Trocar para conta Google autorizada</span>
              </button>
            </div>
          ) : setupRequired === null ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Verificando configuração no Firestore...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-4">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-[#060D1A] border border-[#183159] px-3 py-2 text-[11px] text-slate-300">
                <span className="truncate font-mono-tabular">{firebaseUser.email}</span>
                <button
                  type="button"
                  onClick={() => void signOutFirebase()}
                  className="text-[#F97316] hover:underline shrink-0"
                >
                  Sair
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="admin-user">
                  Usuário / CPF do Administrador
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="admin-user"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Identificador autorizado"
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="admin-pass">
                  {isConfiguring ? 'Nova senha administrativa (mín. 6 caracteres)' : 'Senha administrativa'}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="admin-pass"
                    type="password"
                    required
                    minLength={isConfiguring ? 6 : 1}
                    autoComplete={isConfiguring ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                  />
                </div>
              </div>

              {isConfiguring && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="admin-pass-confirm">
                    Confirmar senha administrativa
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="admin-pass-confirm"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-2 rounded-lg bg-[#F97316] px-6 py-3 text-sm font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60 transition-colors"
              >
                {loading
                  ? 'Processando...'
                  : isConfiguring
                  ? 'Salvar no Firestore e Entrar'
                  : 'Entrar no Painel'}
              </button>

              {!setupRequired && !envOverride && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setPassword('');
                    setConfirmPassword('');
                    setRedefineMode((prev) => !prev);
                  }}
                  className="mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-[#F97316] transition-colors"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>
                    {redefineMode
                      ? 'Voltar para o login normal'
                      : 'Redefinir identificador / senha de acesso'}
                  </span>
                </button>
              )}
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
