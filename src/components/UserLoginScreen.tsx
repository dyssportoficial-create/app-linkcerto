import { AlertCircle, ArrowRight, Lock, Monitor, ShieldCheck, Smartphone, Tv, User } from 'lucide-react';
import React, { useState } from 'react';
import christmasBg from '../assets/images/christmas_snow_bokeh_bg_1796835036074.jpg';
import { loginSubscriberWithFirestore } from '../lib/firestoreRepo';
import type { PlaybackSessionPayload } from '../types';
import { BrandMark } from './BrandMark';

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

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#060D1A] text-slate-100 flex flex-col justify-between">
      {/* Background Natalino */}
      <img
        src={christmasBg}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#060D1A]/75 via-[#060D1A]/60 to-[#060D1A]/85"
      />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-6 px-6 py-5 border-b border-white/10 bg-[#060D1A]/50 backdrop-blur-sm">
        <BrandMark />
        <button
          type="button"
          onClick={onOpenAdmin}
          className="flex items-center gap-2 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#F97316] transition-colors whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="h-4 w-4 text-[#F97316]" />
          <span>Painel Administrativo</span>
        </button>
      </header>

      {/* Main Split Frame */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10">
        <div className="w-full overflow-hidden rounded-2xl border border-white/20 bg-[#0A162B]/80 backdrop-blur-md flex flex-col md:flex-row items-stretch shadow-2xl">
          {/* Banner Showcase */}
          <div className="md:w-[56%] relative overflow-hidden bg-[#071122] min-h-[320px] md:min-h-[480px] flex flex-col items-center justify-center p-8 sm:p-10 text-center">
            <img
              src={christmasBg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#060D1A]/45 via-[#060D1A]/55 to-[#060D1A]/80"
            />
            <div className="relative z-10 flex flex-col items-center">
              <img
                src="/assets/aistudio/logo_branco_d2e8f389.png"
                alt="LINKCERTO TV HD"
                referrerPolicy="no-referrer"
                className="w-full max-w-[320px] max-h-[240px] object-contain select-none drop-shadow-lg"
              />
              <div className="mt-6 max-w-md">
                <p className="text-xs font-semibold tracking-wide text-[#F97316] mb-2">
                  LINKCERTO SUA TV ONLINE
                </p>
                <h1
                  className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  TV AO VIVO, FILMES E SÉRIES EM UM SÓ LUGAR
                </h1>
              </div>
            </div>
          </div>

          {/* Linha branca vertical separando banner e tela de usuários */}
          <div className="hidden md:block w-px bg-white shrink-0 self-stretch" aria-hidden="true" />
          <div className="block md:hidden h-px w-full bg-white/80 shrink-0" aria-hidden="true" />

          {/* Tela de Usuários (Login Form Card) */}
          <div className="md:w-[44%] bg-[#0A162B]/85 p-7 sm:p-9 flex flex-col justify-center">
            <h2 className="font-display text-2xl font-bold text-white">Acessar Plataforma</h2>
            <p className="mt-1 text-sm text-slate-400">
              Entre com o usuário e a senha criados pelo administrador.
            </p>

            {errorMsg && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-red-950/60 border border-red-700/60 p-3.5 text-xs text-red-200">
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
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
                <span>{loading ? 'Validando acesso...' : 'Entrar na TV'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-6 py-4 border-t border-white/10 bg-[#060D1A]/50 backdrop-blur-sm text-center text-xs text-slate-300">
        LINKCERTO TV HD · Reprodução autorizada M3U8 / HLS · Firestore
      </footer>
    </div>
  );
};
