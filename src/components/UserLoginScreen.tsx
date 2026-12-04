import { AlertCircle, ArrowRight, Lock, Monitor, ShieldCheck, Smartphone, Tv, User } from 'lucide-react';
import React, { useState } from 'react';
import { loginSubscriberWithFirestore } from '../lib/firestoreRepo';
import type { PlaybackSessionPayload } from '../types';
import { BrandMark } from './BrandMark';
import { useFirebase } from './FirebaseProvider';

interface UserLoginScreenProps {
  onLoginSuccess: (payload: PlaybackSessionPayload) => void;
  onOpenAdmin: () => void;
}

const DEVICE_PRESETS = [
  { id: 'android-tv', label: 'Android TV / Smart TV', icon: Tv },
  { id: 'tv-box', label: 'TV Box Android', icon: Monitor },
  { id: 'android-mobile', label: 'Celular Android / Web', icon: Smartphone },
];

export const UserLoginScreen: React.FC<UserLoginScreenProps> = ({
  onLoginSuccess,
  onOpenAdmin,
}) => {
  const { firebaseUser, authReady, authError, signInWithGoogle, signOutFirebase } = useFirebase();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [devicePreset, setDevicePreset] = useState(DEVICE_PRESETS[0].id);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const presetObj = DEVICE_PRESETS.find((d) => d.id === devicePreset) || DEVICE_PRESETS[0];
      const deviceId = `${presetObj.id}-${navigator.platform || 'client'}`.slice(0, 64);

      const payload = await loginSubscriberWithFirestore(
        username.trim(),
        password,
        deviceId,
        presetObj.label
      );
      onLoginSuccess(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível validar o acesso.');
    } finally {
      setLoading(false);
    }
  };

  const activeError = errorMsg || authError;

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex flex-col justify-between">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-6 px-6 py-5 border-b border-[#112340]">
        <BrandMark />
        <button
          type="button"
          onClick={onOpenAdmin}
          className="flex items-center gap-2 rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#F97316] transition-colors whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="h-4 w-4 text-[#F97316]" />
          <span>Painel Administrativo</span>
        </button>
      </header>

      {/* Main Split Frame */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10">
        <div className="grid w-full grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Cinema Hero Showcase */}
          <div className="lg:col-span-7 relative overflow-hidden rounded-2xl border border-[#183159] bg-[#0B172C] min-h-[340px] flex flex-col justify-end p-8">
            <img
              src="/src/assets/images/hero_futuristic_family_tv_1796346158546.jpg"
              alt="Família assistindo LINKCERTO TV HD"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#060D1A] via-[#060D1A]/75 to-[#060D1A]/20" />
            <div className="relative z-10 max-w-xl">
              <p className="text-xs font-semibold tracking-wide text-[#F97316] mb-2">
                LINKCERTO SUA TV ONLINE
              </p>
              <h1
                className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight"
                style={{ textWrap: 'balance' }}
              >
                TV AO VIVO, FILMES E SÉRIES EM UM SÓ LUGAR
              </h1>
            </div>
          </div>

          {/* Login Form Card */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0A162B] border border-[#183159] p-7 sm:p-8 flex flex-col justify-center">
            <h2 className="font-display text-2xl font-bold text-white">Acessar Plataforma</h2>
            <p className="mt-1 text-sm text-slate-400">
              Conecte com sua conta Google e entre com o login liberado pelo administrador.
            </p>

            {activeError && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-red-950/60 border border-red-700/60 p-3.5 text-xs text-red-200">
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}

            {!authReady ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Carregando autenticação...
              </div>
            ) : !firebaseUser ? (
              <div className="mt-6 flex flex-col gap-4">
                <div className="rounded-xl bg-[#102547] border border-[#224A87] p-4 text-xs text-slate-200 leading-relaxed">
                  Etapa 1 de 2: conecte sua conta Google para proteger seu acesso e sincronizar favoritos e histórico no Firestore.
                </div>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="flex items-center justify-center gap-2 rounded-lg bg-[#F97316] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#EA580C] transition-colors"
                >
                  <span>Conectar conta Google</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#060D1A] border border-[#183159] px-3 py-2 text-[11px] text-slate-300">
                  <span className="truncate font-mono-tabular">{firebaseUser.email}</span>
                  <button
                    type="button"
                    onClick={() => void signOutFirebase()}
                    className="text-[#F97316] hover:underline shrink-0"
                  >
                    Trocar conta
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="login-username">
                    Usuário
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="login-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Seu login de acesso"
                      className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="login-password">
                    Senha
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Perfil do Dispositivo
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {DEVICE_PRESETS.map((preset) => {
                      const Icon = preset.icon;
                      const active = devicePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setDevicePreset(preset.id)}
                          className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border p-2.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'bg-[#132C54] border-[#F97316] text-white'
                              : 'bg-[#060D1A] border-[#183159] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Icon className={`h-4 w-4 ${active ? 'text-[#F97316]' : 'text-slate-400'}`} />
                          <span className="truncate w-full text-center">
                            {preset.id === 'android-tv' ? 'Android TV' : preset.id === 'tv-box' ? 'TV Box' : 'Celular'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex items-center justify-center gap-2 rounded-lg bg-[#F97316] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60 transition-colors"
                >
                  <span>{loading ? 'Validando no Firestore...' : 'Entrar na TV'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      <footer className="px-6 py-4 border-t border-[#112340] text-center text-xs text-slate-500">
        LINKCERTO TV HD · Reprodução autorizada M3U8 / HLS · Firestore
      </footer>
    </div>
  );
};
