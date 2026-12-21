import { AlertCircle, ArrowRight, Info, Lock, Monitor, ShieldCheck, Smartphone, Tv, User } from 'lucide-react';
import React, { useState } from 'react';
import christmasBackdrop from '../assets/images/christmas_streaming_backdrop_1796946483010.jpg';
import { loginSubscriberWithFirestore } from '../lib/firestoreRepo';
import type { PlaybackSessionPayload } from '../types';
import { BrandMark } from './BrandMark';
import { LearnMoreModal } from './LearnMoreModal';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';
import { TermsOfUseModal } from './TermsOfUseModal';

interface UserLoginScreenProps {
  onLoginSuccess: (payload: PlaybackSessionPayload) => void;
  onOpenAdmin: () => void;
}

const DEVICE_PRESETS = [
  { id: 'roku-tv', label: 'Roku TV / Roku Express', shortLabel: 'Roku TV', icon: Tv },
  { id: 'android-tv', label: 'Android TV / Smart TV', shortLabel: 'Android TV', icon: Tv },
  { id: 'tv-box', label: 'TV Box Android', shortLabel: 'TV Box', icon: Monitor },
  { id: 'android-mobile', label: 'Celular Android / Web', shortLabel: 'Celular', icon: Smartphone },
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
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showLearnMoreModal, setShowLearnMoreModal] = useState(false);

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
        src={christmasBackdrop}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#060D1A]/45 via-[#060D1A]/30 to-[#060D1A]/60"
      />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-6 px-6 py-5 border-b border-white/15 bg-[#040914]/60 backdrop-blur-sm">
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
        <div className="w-full overflow-hidden rounded-2xl border border-white/25 bg-[#060D1A]/65 backdrop-blur-md flex flex-col md:flex-row items-stretch shadow-2xl">
          {/* Banner Showcase */}
          <div className="md:w-[56%] relative overflow-hidden bg-[#040914]/55 min-h-[320px] md:min-h-[480px] flex flex-col items-center justify-center p-8 sm:p-10 text-center">
            <div className="relative z-10 flex flex-col items-center">
              <img
                src="/assets/aistudio/f2ba5319-d157-486e-8e69-898e6a9020e3_561a6efd.png"
                alt="LINKCERTO HD"
                referrerPolicy="no-referrer"
                className="w-full max-w-[380px] sm:max-w-[460px] h-auto object-contain select-none drop-shadow-[0_12px_28px_rgba(0,0,0,0.6)]"
              />
              <div className="mt-6 max-w-md flex flex-col items-center">
                <h1
                  className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-[1.45] tracking-wide"
                >
                  <span>PORQUE É </span>
                  <span className="inline-block rounded-[4px] bg-[#F97316] px-2.5 py-0.5 text-white whitespace-nowrap shadow-[0_4px_16px_rgba(249,115,22,0.5)]">
                    MUITO +
                  </span>
                  <br />
                  <span>DO QUE INTERNET</span>
                </h1>
                <button
                  type="button"
                  onClick={() => setShowLearnMoreModal(true)}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-4 py-2 text-xs font-semibold text-slate-100 hover:border-[#F97316] transition-colors"
                >
                  <Info className="h-3.5 w-3.5 text-[#F97316]" />
                  <span>Saiba mais</span>
                </button>
              </div>
            </div>
          </div>

          {/* Linha dourada brilhante vertical separando banner e tela de usuários */}
          <div
            className="hidden md:block w-[2px] my-10 shrink-0 self-stretch rounded-full bg-gradient-to-b from-amber-400/20 via-[#FEF08A] to-amber-400/20 shadow-[0_0_14px_rgba(251,191,36,0.9)]"
            aria-hidden="true"
          />
          <div
            className="block md:hidden h-[2px] mx-8 shrink-0 rounded-full bg-gradient-to-r from-amber-400/20 via-[#FEF08A] to-amber-400/20 shadow-[0_0_12px_rgba(251,191,36,0.85)]"
            aria-hidden="true"
          />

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
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                        <span className="truncate w-full text-center">{preset.shortLabel}</span>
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

      <footer className="relative z-10 px-6 py-4 border-t border-white/10 bg-[#060D1A]/50 backdrop-blur-sm text-center text-xs text-slate-300 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span>LINKCERTO TV HD · Reprodução autorizada M3U8 / HLS · Firestore</span>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <button
          type="button"
          onClick={() => setShowLearnMoreModal(true)}
          className="font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-[#F97316] hover:decoration-[#F97316] transition-colors"
        >
          Saiba Mais
        </button>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <a
          href="https://wa.me/5584996280261"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-[#F97316] hover:decoration-[#F97316] transition-colors"
        >
          Suporte WhatsApp: (84) 99628-0261
        </a>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <a
          href="mailto:dyssportoficial@gmail.com"
          className="font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-[#F97316] hover:decoration-[#F97316] transition-colors"
        >
          Contato: dyssportoficial@gmail.com
        </a>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <button
          type="button"
          onClick={() => setShowTermsModal(true)}
          className="font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-[#F97316] hover:decoration-[#F97316] transition-colors"
        >
          Termos de Uso
        </button>
        <span aria-hidden="true" className="text-slate-500">·</span>
        <button
          type="button"
          onClick={() => setShowPrivacyModal(true)}
          className="font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-[#F97316] hover:decoration-[#F97316] transition-colors"
        >
          Política de Privacidade
        </button>
      </footer>

      {showLearnMoreModal && <LearnMoreModal onClose={() => setShowLearnMoreModal(false)} />}
      {showPrivacyModal && <PrivacyPolicyModal onClose={() => setShowPrivacyModal(false)} />}
      {showTermsModal && <TermsOfUseModal onClose={() => setShowTermsModal(false)} />}
    </div>
  );
};
