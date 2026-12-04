import { AlertCircle, ArrowLeft, Lock, ShieldCheck, User } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';

interface AdminLoginScreenProps {
  onSuccess: (token: string) => void;
  onBackToApp: () => void;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  onSuccess,
  onBackToApp,
}) => {
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/auth/status')
      .then((r) => r.json())
      .then((data) => setSetupRequired(Boolean(data.setupRequired)))
      .catch(() => setSetupRequired(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!username.trim()) {
      setErrorMsg('Informe o usuário / CPF autorizado do administrador.');
      return;
    }

    if (setupRequired && password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = setupRequired ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Falha na autenticação administrativa.');
        return;
      }
      onSuccess(data.token);
    } catch {
      setErrorMsg('Erro de comunicação com o servidor.');
    } finally {
      setLoading(false);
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
                {setupRequired ? 'Configurar Administrador' : 'Painel Administrativo'}
              </h1>
              <p className="text-xs text-slate-400">
                {setupRequired
                  ? 'Defina o identificador exclusivo e a senha mestre de gerenciamento.'
                  : 'Acesso restrito exclusivamente ao administrador autorizado.'}
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-red-950/60 border border-red-700/60 p-3.5 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {setupRequired === null ? (
            <div className="py-8 text-center text-sm text-slate-400">Verificando status do servidor...</div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-4">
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
                  {setupRequired ? 'Nova senha administrativa (mín. 6 caracteres)' : 'Senha administrativa'}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="admin-pass"
                    type="password"
                    required
                    minLength={setupRequired ? 6 : 1}
                    autoComplete={setupRequired ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                  />
                </div>
              </div>

              {setupRequired && (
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
                  : setupRequired
                  ? 'Salvar e Entrar no Painel'
                  : 'Entrar no Painel'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
